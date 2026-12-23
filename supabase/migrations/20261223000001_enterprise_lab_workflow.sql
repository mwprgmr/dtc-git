-- ============================================================================
-- DTC Calibration Management System
-- Dorar Tammam Contracting EST — Riyadh, Saudi Arabia
-- Migration: 20261223000001_enterprise_lab_workflow.sql
--
-- Scope (strictly additive — zero destructive drops/truncates/deletes):
--   1. Lab configuration & atomic numbering sequences (lab_settings).
--   2. Technical specification fields on instruments & traceability fields on
--      reference_standards.
--   3. Work order receipt, environmental conditions, adjustment, and
--      as-found/as-left summary fields.
--   4. Multi-function grouping (calibration_functions), extended measurement
--      columns (as-found/as-left, error, correction, deviation, tolerance,
--      pass/fail, uncertainty), GUM uncertainty budget table
--      (calibration_uncertainty_budgets), work_order_reference_standards join
--      table, and calibration_attachments metadata table.
--   5. Corrective-action / CAPA fields on oot_events.
--   6. Certificate designer layout, calibration/due dates, and summary fields.
--   7. Updated non-PII QR verification RPC with revision & due date metadata.
--   8. Strict RLS policies on all new tables + PostgREST schema reload.
--
-- Integrity note: Zero invented calibration formulas, hardcoded tolerances,
--                 or ISO compliance/accreditation claims are seeded here.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ENUMERATED TYPES (IDEMPOTENT)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tolerance_mode') THEN
    CREATE TYPE public.tolerance_mode AS ENUM (
      'none',
      'absolute',
      'percent_reading',
      'percent_fs',
      'explicit_range'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'point_direction') THEN
    CREATE TYPE public.point_direction AS ENUM ('single', 'up', 'down');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'acceptance_result') THEN
    CREATE TYPE public.acceptance_result AS ENUM ('unrated', 'pass', 'fail', 'marginal');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'uncertainty_type') THEN
    CREATE TYPE public.uncertainty_type AS ENUM ('A', 'B');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'uncertainty_distribution') THEN
    CREATE TYPE public.uncertainty_distribution AS ENUM (
      'normal',
      'rectangular',
      'triangular',
      'u_shaped',
      'custom'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'oot_severity') THEN
    CREATE TYPE public.oot_severity AS ENUM ('minor', 'major', 'critical');
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. LAB SETTINGS & ATOMIC NUMBERING SEQUENCES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lab_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  company_name TEXT NOT NULL DEFAULT 'Dorar Tammam Contracting EST',
  lab_division TEXT NOT NULL DEFAULT 'Calibration Laboratory',
  address TEXT NOT NULL DEFAULT 'Riyadh, Saudi Arabia',
  phone TEXT,
  email TEXT,
  website TEXT,
  work_order_prefix TEXT NOT NULL DEFAULT 'WO',
  work_order_next_seq INTEGER NOT NULL DEFAULT 1 CHECK (work_order_next_seq >= 1),
  certificate_prefix TEXT NOT NULL DEFAULT 'DTC-CAL',
  certificate_next_seq INTEGER NOT NULL DEFAULT 1 CHECK (certificate_next_seq >= 1),
  default_coverage_factor NUMERIC(6,3) NOT NULL DEFAULT 2.000 CHECK (default_coverage_factor > 0),
  default_guardband_percent NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (default_guardband_percent >= 0 AND default_guardband_percent < 100),
  certificate_disclaimer TEXT NOT NULL DEFAULT 'Results relate only to the items calibrated under the recorded environmental conditions. Conformity declarations apply strictly to the tolerance limits specified in this record.',
  uncertainty_statement_template TEXT NOT NULL DEFAULT 'Reported expanded uncertainty is calculated by combining user-entered Type A and Type B standard uncertainty components and multiplying by the stated coverage factor k.',
  default_signatory_name TEXT,
  default_signatory_title TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.lab_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_lab_settings_updated_at ON public.lab_settings;
CREATE TRIGGER trg_lab_settings_updated_at
  BEFORE UPDATE ON public.lab_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.lab_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lab_settings_select_internal" ON public.lab_settings;
CREATE POLICY "lab_settings_select_internal"
  ON public.lab_settings FOR SELECT
  USING (public.is_internal_staff());

DROP POLICY IF EXISTS "lab_settings_update_admin_manager" ON public.lab_settings;
CREATE POLICY "lab_settings_update_admin_manager"
  ON public.lab_settings FOR UPDATE
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- Atomic configurable sequence allocator (Year-prefixed, gap-safe inside row lock)
CREATE OR REPLACE FUNCTION public.next_lab_number(p_kind TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix TEXT;
  v_seq INTEGER;
  v_year TEXT := TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY');
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_internal_staff() THEN
    RAISE EXCEPTION 'Unauthorized to allocate laboratory reference numbers.';
  END IF;

  INSERT INTO public.lab_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

  IF p_kind = 'work_order' THEN
    UPDATE public.lab_settings
      SET work_order_next_seq = work_order_next_seq + 1,
          updated_at = NOW()
      WHERE id = 1
      RETURNING work_order_prefix, work_order_next_seq - 1 INTO v_prefix, v_seq;
  ELSIF p_kind = 'certificate' THEN
    UPDATE public.lab_settings
      SET certificate_next_seq = certificate_next_seq + 1,
          updated_at = NOW()
      WHERE id = 1
      RETURNING certificate_prefix, certificate_next_seq - 1 INTO v_prefix, v_seq;
  ELSE
    RAISE EXCEPTION 'Unsupported number sequence kind: %', p_kind;
  END IF;

  RETURN format('%s-%s-%s', v_prefix, v_year, LPAD(v_seq::TEXT, 5, '0'));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.next_lab_number(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.next_lab_number(TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. INSTRUMENTS: TECHNICAL SPECIFICATIONS
-- ----------------------------------------------------------------------------
ALTER TABLE public.instruments
  ADD COLUMN IF NOT EXISTS measurement_range TEXT,
  ADD COLUMN IF NOT EXISTS accuracy_class TEXT,
  ADD COLUMN IF NOT EXISTS resolution TEXT,
  ADD COLUMN IF NOT EXISTS unit_of_measure TEXT,
  ADD COLUMN IF NOT EXISTS procedure_reference TEXT,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS recall_status TEXT NOT NULL DEFAULT 'in_service';

-- ----------------------------------------------------------------------------
-- 4. REFERENCE STANDARDS: TRACEABILITY FIELDS
-- ----------------------------------------------------------------------------
ALTER TABLE public.reference_standards
  ADD COLUMN IF NOT EXISTS certificate_number TEXT,
  ADD COLUMN IF NOT EXISTS traceability_source TEXT,
  ADD COLUMN IF NOT EXISTS calibration_date DATE,
  ADD COLUMN IF NOT EXISTS measurement_range TEXT,
  ADD COLUMN IF NOT EXISTS accuracy_spec TEXT,
  ADD COLUMN IF NOT EXISTS uncertainty_statement TEXT;

-- ----------------------------------------------------------------------------
-- 5. WORK ORDERS: RECEIPT, ENVIRONMENT, ADJUSTMENT & SUMMARY FIELDS
-- ----------------------------------------------------------------------------
ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS received_condition TEXT,
  ADD COLUMN IF NOT EXISTS received_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS procedure_reference TEXT,
  ADD COLUMN IF NOT EXISTS environmental_temp_c NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS environmental_rh_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS environmental_pressure_hpa NUMERIC(7,2),
  ADD COLUMN IF NOT EXISTS environmental_notes TEXT,
  ADD COLUMN IF NOT EXISTS as_found_status public.acceptance_result NOT NULL DEFAULT 'unrated',
  ADD COLUMN IF NOT EXISTS as_left_status public.acceptance_result NOT NULL DEFAULT 'unrated',
  ADD COLUMN IF NOT EXISTS adjustment_performed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS adjustment_notes TEXT,
  ADD COLUMN IF NOT EXISTS technician_notes TEXT,
  ADD COLUMN IF NOT EXISTS calibration_date DATE,
  ADD COLUMN IF NOT EXISTS coverage_factor_k NUMERIC(6,3) DEFAULT 2.000;

-- ----------------------------------------------------------------------------
-- 6. WORK ORDER <-> REFERENCE STANDARDS LINK TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.work_order_reference_standards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
  reference_standard_id UUID NOT NULL REFERENCES public.reference_standards(id) ON DELETE RESTRICT,
  certificate_number_snapshot TEXT,
  due_date_snapshot DATE,
  traceability_snapshot TEXT,
  linked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (work_order_id, reference_standard_id)
);

CREATE INDEX IF NOT EXISTS idx_wo_ref_std_wo ON public.work_order_reference_standards(work_order_id);

ALTER TABLE public.work_order_reference_standards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wo_ref_std_select_internal" ON public.work_order_reference_standards;
CREATE POLICY "wo_ref_std_select_internal"
  ON public.work_order_reference_standards FOR SELECT
  USING (public.is_internal_staff());

DROP POLICY IF EXISTS "wo_ref_std_write_staff" ON public.work_order_reference_standards;
CREATE POLICY "wo_ref_std_write_staff"
  ON public.work_order_reference_standards FOR ALL
  USING (public.get_current_user_role() IN ('Admin', 'Manager', 'Technician', 'QA'))
  WITH CHECK (public.get_current_user_role() IN ('Admin', 'Manager', 'Technician', 'QA'));

-- ----------------------------------------------------------------------------
-- 7. CALIBRATION FUNCTIONS (MULTI-FUNCTION TEST GROUPING)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.calibration_functions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  range_min NUMERIC,
  range_max NUMERIC,
  full_scale_value NUMERIC,
  tolerance_mode public.tolerance_mode NOT NULL DEFAULT 'none',
  tolerance_value NUMERIC,
  tolerance_percent NUMERIC,
  guardband_percent NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  sort_order INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cal_functions_wo ON public.calibration_functions(work_order_id, sort_order);

DROP TRIGGER IF EXISTS trg_cal_functions_updated_at ON public.calibration_functions;
CREATE TRIGGER trg_cal_functions_updated_at
  BEFORE UPDATE ON public.calibration_functions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.calibration_functions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cal_functions_select_staff_or_customer" ON public.calibration_functions;
CREATE POLICY "cal_functions_select_staff_or_customer"
  ON public.calibration_functions FOR SELECT
  USING (
    public.is_internal_staff()
    OR EXISTS (
      SELECT 1 FROM public.work_orders wo
      WHERE wo.id = calibration_functions.work_order_id
        AND wo.customer_id = public.get_current_user_customer_id()
        AND wo.status = 'completed'
    )
  );

DROP POLICY IF EXISTS "cal_functions_write_staff" ON public.calibration_functions;
CREATE POLICY "cal_functions_write_staff"
  ON public.calibration_functions FOR ALL
  USING (
    public.is_admin_or_manager()
    OR (
      public.get_current_user_role() = 'Technician'
      AND EXISTS (
        SELECT 1 FROM public.work_orders wo
        WHERE wo.id = calibration_functions.work_order_id
          AND wo.assigned_technician_id = auth.uid()
          AND wo.status IN ('draft', 'scheduled', 'in_progress')
      )
    )
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (
      public.get_current_user_role() = 'Technician'
      AND EXISTS (
        SELECT 1 FROM public.work_orders wo
        WHERE wo.id = calibration_functions.work_order_id
          AND wo.assigned_technician_id = auth.uid()
          AND wo.status IN ('draft', 'scheduled', 'in_progress')
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 8. CALIBRATION MEASUREMENTS: EXTENDED AS-FOUND / AS-LEFT & CALCULATIONS
-- ----------------------------------------------------------------------------
ALTER TABLE public.calibration_measurements
  ADD COLUMN IF NOT EXISTS function_id UUID REFERENCES public.calibration_functions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS point_index INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS direction public.point_direction NOT NULL DEFAULT 'single',
  ADD COLUMN IF NOT EXISTS as_found_indicated TEXT,
  ADD COLUMN IF NOT EXISTS as_left_indicated TEXT,
  ADD COLUMN IF NOT EXISTS error_as_found NUMERIC,
  ADD COLUMN IF NOT EXISTS correction_as_found NUMERIC,
  ADD COLUMN IF NOT EXISTS deviation_as_found NUMERIC,
  ADD COLUMN IF NOT EXISTS error_as_left NUMERIC,
  ADD COLUMN IF NOT EXISTS correction_as_left NUMERIC,
  ADD COLUMN IF NOT EXISTS deviation_as_left NUMERIC,
  ADD COLUMN IF NOT EXISTS lower_limit NUMERIC,
  ADD COLUMN IF NOT EXISTS upper_limit NUMERIC,
  ADD COLUMN IF NOT EXISTS pass_fail_as_found public.acceptance_result NOT NULL DEFAULT 'unrated',
  ADD COLUMN IF NOT EXISTS pass_fail_as_left public.acceptance_result NOT NULL DEFAULT 'unrated',
  ADD COLUMN IF NOT EXISTS expanded_uncertainty NUMERIC,
  ADD COLUMN IF NOT EXISTS coverage_factor NUMERIC(6,3);

CREATE INDEX IF NOT EXISTS idx_measurements_function ON public.calibration_measurements(function_id, point_index);

-- ----------------------------------------------------------------------------
-- 9. UNCERTAINTY BUDGET (GUM TYPE A / TYPE B CONTRIBUTORS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.calibration_uncertainty_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
  function_id UUID REFERENCES public.calibration_functions(id) ON DELETE SET NULL,
  source_name TEXT NOT NULL,
  uncertainty_type public.uncertainty_type NOT NULL DEFAULT 'B',
  distribution public.uncertainty_distribution NOT NULL DEFAULT 'rectangular',
  half_width_value NUMERIC NOT NULL,
  divisor NUMERIC NOT NULL CHECK (divisor > 0),
  sensitivity_coeff NUMERIC NOT NULL DEFAULT 1,
  degrees_of_freedom NUMERIC,
  unit TEXT NOT NULL DEFAULT '',
  standard_uncertainty NUMERIC,
  contribution_sq NUMERIC,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_uncertainty_wo ON public.calibration_uncertainty_budgets(work_order_id);

DROP TRIGGER IF EXISTS trg_uncertainty_updated_at ON public.calibration_uncertainty_budgets;
CREATE TRIGGER trg_uncertainty_updated_at
  BEFORE UPDATE ON public.calibration_uncertainty_budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.calibration_uncertainty_budgets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "uncertainty_select_internal" ON public.calibration_uncertainty_budgets;
CREATE POLICY "uncertainty_select_internal"
  ON public.calibration_uncertainty_budgets FOR SELECT
  USING (public.is_internal_staff());

DROP POLICY IF EXISTS "uncertainty_write_staff" ON public.calibration_uncertainty_budgets;
CREATE POLICY "uncertainty_write_staff"
  ON public.calibration_uncertainty_budgets FOR ALL
  USING (
    public.is_admin_or_manager()
    OR (
      public.get_current_user_role() = 'Technician'
      AND EXISTS (
        SELECT 1 FROM public.work_orders wo
        WHERE wo.id = calibration_uncertainty_budgets.work_order_id
          AND wo.assigned_technician_id = auth.uid()
          AND wo.status IN ('draft', 'scheduled', 'in_progress')
      )
    )
    OR public.get_current_user_role() = 'QA'
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (
      public.get_current_user_role() = 'Technician'
      AND EXISTS (
        SELECT 1 FROM public.work_orders wo
        WHERE wo.id = calibration_uncertainty_budgets.work_order_id
          AND wo.assigned_technician_id = auth.uid()
          AND wo.status IN ('draft', 'scheduled', 'in_progress')
      )
    )
    OR public.get_current_user_role() = 'QA'
  );

-- ----------------------------------------------------------------------------
-- 10. CALIBRATION ATTACHMENTS (PRIVATE BUCKET METADATA)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.calibration_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES public.work_orders(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
  storage_bucket TEXT NOT NULL DEFAULT 'calibration-documents',
  storage_path TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attachments_wo ON public.calibration_attachments(work_order_id);

ALTER TABLE public.calibration_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "attachments_select_internal" ON public.calibration_attachments;
CREATE POLICY "attachments_select_internal"
  ON public.calibration_attachments FOR SELECT
  USING (public.is_internal_staff());

DROP POLICY IF EXISTS "attachments_insert_staff" ON public.calibration_attachments;
CREATE POLICY "attachments_insert_staff"
  ON public.calibration_attachments FOR INSERT
  WITH CHECK (public.get_current_user_role() IN ('Admin', 'Manager', 'Technician', 'QA'));

DROP POLICY IF EXISTS "attachments_delete_admin_manager" ON public.calibration_attachments;
CREATE POLICY "attachments_delete_admin_manager"
  ON public.calibration_attachments FOR DELETE
  USING (public.is_admin_or_manager());

-- ----------------------------------------------------------------------------
-- 11. OOT EVENTS: CAPA & SEVERITY FIELDS
-- ----------------------------------------------------------------------------
ALTER TABLE public.oot_events
  ADD COLUMN IF NOT EXISTS severity public.oot_severity NOT NULL DEFAULT 'major',
  ADD COLUMN IF NOT EXISTS root_cause TEXT,
  ADD COLUMN IF NOT EXISTS corrective_action TEXT,
  ADD COLUMN IF NOT EXISTS preventive_action TEXT,
  ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS due_date DATE,
  ADD COLUMN IF NOT EXISTS as_found_summary TEXT;

-- ----------------------------------------------------------------------------
-- 12. CERTIFICATES: DESIGNER LAYOUT, DATES & SUMMARIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS calibration_date DATE,
  ADD COLUMN IF NOT EXISTS due_date DATE,
  ADD COLUMN IF NOT EXISTS revision_reason TEXT,
  ADD COLUMN IF NOT EXISTS authorized_signatory_name TEXT,
  ADD COLUMN IF NOT EXISTS authorized_signatory_title TEXT,
  ADD COLUMN IF NOT EXISTS layout_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS environmental_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS uncertainty_summary JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Upgrade public non-PII verification RPC to include revision & dates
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
    c.revision_number,
    c.status,
    c.issued_at,
    c.calibration_date,
    c.due_date,
    c.revoked_at,
    c.revocation_reason,
    c.qr_enabled,
    i.name AS instrument_name,
    i.asset_tag AS instrument_asset_tag,
    i.manufacturer AS instrument_manufacturer,
    i.model AS instrument_model,
    i.serial_number AS instrument_serial_number,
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
      'revision_number', v_row.revision_number,
      'revoked_at', v_row.revoked_at,
      'revocation_reason', v_row.revocation_reason
    );
  END IF;

  IF v_row.status <> 'issued' THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'not_issued');
  END IF;

  RETURN jsonb_build_object(
    'valid', TRUE,
    'document_reference', v_row.document_reference,
    'revision_number', v_row.revision_number,
    'status', v_row.status,
    'issued_at', v_row.issued_at,
    'calibration_date', v_row.calibration_date,
    'due_date', v_row.due_date,
    'instrument_name', v_row.instrument_name,
    'instrument_asset_tag', v_row.instrument_asset_tag,
    'instrument_manufacturer', v_row.instrument_manufacturer,
    'instrument_model', v_row.instrument_model,
    'instrument_serial_number', v_row.instrument_serial_number,
    'customer_organization', v_row.customer_organization
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_certificate_by_hash(TEXT) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
