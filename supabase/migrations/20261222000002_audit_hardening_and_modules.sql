-- ============================================================================
-- DTC Calibration Management System
-- Migration: 20261222000002_audit_hardening_and_modules.sql
--
-- Scope:
--   1. Security hardening of RLS policies (profiles PII, audit log immutability,
--      work order integrity/state transitions, customer certificate download).
--   2. Real tables for calibration_measurements, qa_reviews, and oot_events.
--   3. Hashed secure QR verification token columns & non-PII verification RPC.
--
-- Note: Zero calibration formulas, tolerance rules, uncertainty calculations,
--       or compliance claims are defined here.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ENUMERATED TYPES
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'qa_decision') THEN
    CREATE TYPE public.qa_decision AS ENUM ('approved', 'rejected');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'oot_status') THEN
    CREATE TYPE public.oot_status AS ENUM ('open', 'under_review', 'closed');
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. SECURITY HARDENING: PROFILES PII SCOPING
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "profiles_select_own_or_admin_manager" ON public.profiles;

CREATE POLICY "profiles_select_own_or_admin_manager"
  ON public.profiles FOR SELECT
  USING (
    id = auth.uid()
    OR public.is_admin_or_manager()
    OR (
      public.get_current_user_role() IN ('Technician', 'QA')
      AND role IN ('Admin', 'Manager', 'Technician', 'QA')
    )
  );

-- ----------------------------------------------------------------------------
-- 3. SECURITY HARDENING: AUDIT LOGS (STAFF WRITE + STRICT IMMUTABILITY)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "audit_logs_insert_authenticated" ON public.audit_logs;

CREATE POLICY "audit_logs_insert_staff_only"
  ON public.audit_logs FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND actor_id = auth.uid()
    AND public.is_internal_staff()
  );

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs records are append-only and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- ----------------------------------------------------------------------------
-- 4. WORK ORDER INTEGRITY (SAME-CUSTOMER LINKING & QA GATE)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_work_order_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inst_customer_id UUID;
  v_role public.user_role;
BEGIN
  -- Ensure instrument belongs to the specified customer
  SELECT customer_id INTO v_inst_customer_id
  FROM public.instruments
  WHERE id = NEW.instrument_id;

  IF v_inst_customer_id IS NULL THEN
    RAISE EXCEPTION 'Referenced instrument does not exist.';
  END IF;

  IF v_inst_customer_id <> NEW.customer_id THEN
    RAISE EXCEPTION 'Instrument does not belong to the specified customer.';
  END IF;

  -- Prevent Technicians from bypassing QA approval or re-linking customer/instrument
  IF auth.uid() IS NOT NULL THEN
    v_role := public.get_current_user_role();
    IF TG_OP = 'UPDATE' AND v_role = 'Technician' THEN
      IF NEW.customer_id <> OLD.customer_id OR NEW.instrument_id <> OLD.instrument_id THEN
        RAISE EXCEPTION 'Technicians cannot reassign customer or instrument on a work order.';
      END IF;
      IF NEW.status = 'completed' AND OLD.status <> 'completed' THEN
        RAISE EXCEPTION 'Work orders cannot be marked completed without QA approval.';
      END IF;
    END IF;
  END IF;

  -- Automatically stamp completed_at when transitioning into completed
  IF TG_OP = 'UPDATE' AND NEW.status = 'completed' AND (OLD.status IS DISTINCT FROM 'completed') AND NEW.completed_at IS NULL THEN
    NEW.completed_at := NOW();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_work_orders_integrity ON public.work_orders;
CREATE TRIGGER trg_work_orders_integrity
  BEFORE INSERT OR UPDATE ON public.work_orders
  FOR EACH ROW EXECUTE FUNCTION public.enforce_work_order_integrity();

-- ----------------------------------------------------------------------------
-- 5. CALIBRATION MEASUREMENTS (RAW USER-ENTERED OBSERVATIONS ONLY)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.calibration_measurements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
  reference_standard_id UUID REFERENCES public.reference_standards(id) ON DELETE SET NULL,
  parameter_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  nominal_value TEXT,
  reference_value TEXT,
  indicated_value TEXT,
  notes TEXT,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_measurements_work_order ON public.calibration_measurements(work_order_id);

DROP TRIGGER IF EXISTS trg_measurements_updated_at ON public.calibration_measurements;
CREATE TRIGGER trg_measurements_updated_at
  BEFORE UPDATE ON public.calibration_measurements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.calibration_measurements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "measurements_select_staff_or_customer_completed"
  ON public.calibration_measurements FOR SELECT
  USING (
    public.is_internal_staff()
    OR EXISTS (
      SELECT 1 FROM public.work_orders wo
      WHERE wo.id = calibration_measurements.work_order_id
        AND wo.customer_id = public.get_current_user_customer_id()
        AND wo.status = 'completed'
    )
  );

CREATE POLICY "measurements_insert_authorized_staff"
  ON public.calibration_measurements FOR INSERT
  WITH CHECK (
    public.is_admin_or_manager()
    OR (
      public.get_current_user_role() = 'Technician'
      AND EXISTS (
        SELECT 1 FROM public.work_orders wo
        WHERE wo.id = calibration_measurements.work_order_id
          AND wo.assigned_technician_id = auth.uid()
          AND wo.status IN ('draft', 'scheduled', 'in_progress')
      )
    )
  );

CREATE POLICY "measurements_update_authorized_staff"
  ON public.calibration_measurements FOR UPDATE
  USING (
    public.is_admin_or_manager()
    OR (
      public.get_current_user_role() = 'Technician'
      AND EXISTS (
        SELECT 1 FROM public.work_orders wo
        WHERE wo.id = calibration_measurements.work_order_id
          AND wo.assigned_technician_id = auth.uid()
          AND wo.status IN ('draft', 'scheduled', 'in_progress')
      )
    )
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR public.get_current_user_role() = 'Technician'
  );

CREATE POLICY "measurements_delete_admin_manager"
  ON public.calibration_measurements FOR DELETE
  USING (public.is_admin_or_manager());

-- ----------------------------------------------------------------------------
-- 6. QA REVIEWS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.qa_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  decision public.qa_decision NOT NULL,
  comments TEXT,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_qa_reviews_work_order ON public.qa_reviews(work_order_id);

ALTER TABLE public.qa_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "qa_reviews_select_internal"
  ON public.qa_reviews FOR SELECT
  USING (public.is_internal_staff());

CREATE POLICY "qa_reviews_insert_qa_admin"
  ON public.qa_reviews FOR INSERT
  WITH CHECK (
    reviewer_id = auth.uid()
    AND public.get_current_user_role() IN ('QA', 'Admin', 'Manager')
  );

-- ----------------------------------------------------------------------------
-- 7. OOT EVENTS (DESCRIPTIVE TRACKING ONLY)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.oot_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID REFERENCES public.work_orders(id) ON DELETE SET NULL,
  instrument_id UUID NOT NULL REFERENCES public.instruments(id) ON DELETE RESTRICT,
  description TEXT NOT NULL,
  impact_notes TEXT,
  status public.oot_status NOT NULL DEFAULT 'open',
  reported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_oot_events_updated_at ON public.oot_events;
CREATE TRIGGER trg_oot_events_updated_at
  BEFORE UPDATE ON public.oot_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.oot_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "oot_events_select_internal"
  ON public.oot_events FOR SELECT
  USING (public.is_internal_staff());

CREATE POLICY "oot_events_write_internal"
  ON public.oot_events FOR ALL
  USING (public.get_current_user_role() IN ('Admin', 'Manager', 'QA', 'Technician'))
  WITH CHECK (public.get_current_user_role() IN ('Admin', 'Manager', 'QA', 'Technician'));

-- ----------------------------------------------------------------------------
-- 8. CERTIFICATES: HASHED SECURE QR VERIFICATION TOKENS
-- ----------------------------------------------------------------------------

ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS verification_token_hash TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS verification_code_hint TEXT,
  ADD COLUMN IF NOT EXISTS qr_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS revocation_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_certificates_verification_hash
  ON public.certificates(verification_token_hash)
  WHERE verification_token_hash IS NOT NULL;

-- Safe non-PII verification RPC (looks up strictly by SHA-256 hash of secret token)
CREATE OR REPLACE FUNCTION public.verify_certificate_by_hash(p_token_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
BEGIN
  IF p_token_hash IS NULL OR length(trim(p_token_hash)) <> 64 THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'invalid_token');
  END IF;

  SELECT
    c.id,
    c.document_reference,
    c.status,
    c.issued_at,
    c.revoked_at,
    c.qr_enabled,
    i.name AS instrument_name,
    i.asset_tag AS instrument_asset_tag,
    cu.name AS customer_organization
  INTO v_row
  FROM public.certificates c
  JOIN public.instruments i ON i.id = c.instrument_id
  JOIN public.customers cu ON cu.id = c.customer_id
  WHERE c.verification_token_hash = lower(trim(p_token_hash))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'not_found');
  END IF;

  IF NOT v_row.qr_enabled THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'disabled');
  END IF;

  IF v_row.status = 'revoked' OR v_row.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'reason', 'revoked',
      'document_reference', v_row.document_reference,
      'revoked_at', v_row.revoked_at
    );
  END IF;

  IF v_row.status <> 'issued' THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'not_issued');
  END IF;

  RETURN jsonb_build_object(
    'valid', TRUE,
    'document_reference', v_row.document_reference,
    'status', v_row.status,
    'issued_at', v_row.issued_at,
    'instrument_name', v_row.instrument_name,
    'instrument_asset_tag', v_row.instrument_asset_tag,
    'customer_organization', v_row.customer_organization
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. STORAGE POLICY: CUSTOMERS MAY READ ONLY THEIR OWN ISSUED CERTIFICATE PDFS
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "storage_calibration_docs_read_customer_issued" ON storage.objects;

CREATE POLICY "storage_calibration_docs_read_customer_issued"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'calibration-documents'
    AND EXISTS (
      SELECT 1 FROM public.certificates c
      WHERE c.storage_bucket = 'calibration-documents'
        AND c.storage_path = storage.objects.name
        AND c.status = 'issued'
        AND c.customer_id = public.get_current_user_customer_id()
    )
  );
