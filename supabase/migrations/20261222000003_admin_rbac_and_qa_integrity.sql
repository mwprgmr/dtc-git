-- ============================================================================
-- DTC Calibration Management System
-- Migration: 20261222000003_admin_rbac_and_qa_integrity.sql
--
-- Scope (strictly additive — zero destructive table/column/data changes):
--   1. Explicitly grant EXECUTE on public.get_dashboard_summary(INTEGER) to
--      authenticated callers (function remains SECURITY INVOKER so RLS applies).
--   2. Add public.is_admin() helper.
--   3. Prevent ANY authenticated user (including Admin via profile update)
--      from changing their own role or deactivating their own account.
--   4. Preserve independent QA review records:
--        - Add is_independent and reviewed_by_role columns to public.qa_reviews.
--        - Automatically compute is_independent on INSERT (blocks non-Admin
--          self-review; flags Admin self-review with is_independent = FALSE).
--        - Make public.qa_reviews strictly append-only (no UPDATE or DELETE).
--   5. Add revision tracking columns to public.certificates (no auto-numbering).
--   6. Tighten DELETE on public.oot_events to Admin and Manager.
--   7. Notify PostgREST to reload its schema cache.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXPLICIT RPC PERMISSION FOR DASHBOARD SUMMARY (RLS STILL ENFORCED)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'get_dashboard_summary'
      AND pg_get_function_identity_arguments(p.oid) = 'p_due_window_days integer'
  ) THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.get_dashboard_summary(INTEGER) FROM anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_dashboard_summary(INTEGER) TO authenticated, service_role';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. ADMIN ROLE HELPER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.get_current_user_role() = 'Admin', FALSE);
$$;

-- ----------------------------------------------------------------------------
-- 3. PREVENT SELF ROLE ESCALATION & SELF LOCKOUT ON public.profiles
--    SQL Editor / service_role (auth.uid() IS NULL) can still bootstrap Admin.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_self_role_or_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role public.user_role;
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.id = auth.uid() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Users cannot change their own role.';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Users cannot change their own active status.';
    END IF;
    v_caller_role := public.get_current_user_role();
    IF v_caller_role IS DISTINCT FROM 'Admin' AND NEW.customer_id IS DISTINCT FROM OLD.customer_id THEN
      RAISE EXCEPTION 'Users cannot change their own customer organization link.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_prevent_self_escalation ON public.profiles;
CREATE TRIGGER trg_profiles_prevent_self_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_role_or_status_change();

-- ----------------------------------------------------------------------------
-- 4. QA REVIEW INDEPENDENCE & IMMUTABILITY
-- ----------------------------------------------------------------------------
ALTER TABLE public.qa_reviews
  ADD COLUMN IF NOT EXISTS is_independent BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS reviewed_by_role public.user_role;

CREATE OR REPLACE FUNCTION public.populate_qa_review_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recorded_measurement BOOLEAN;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.reviewed_by_role := public.get_current_user_role();
  ELSIF NEW.reviewed_by_role IS NULL THEN
    SELECT p.role INTO NEW.reviewed_by_role
    FROM public.profiles p
    WHERE p.id = NEW.reviewer_id
    LIMIT 1;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.calibration_measurements m
    WHERE m.work_order_id = NEW.work_order_id
      AND m.recorded_by = NEW.reviewer_id
  ) INTO v_recorded_measurement;

  NEW.is_independent := NOT v_recorded_measurement;

  IF NOT NEW.is_independent AND NEW.reviewed_by_role IS DISTINCT FROM 'Admin' THEN
    RAISE EXCEPTION 'Self-review is not permitted. An independent QA reviewer must approve this work order.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_qa_reviews_integrity ON public.qa_reviews;
CREATE TRIGGER trg_qa_reviews_integrity
  BEFORE INSERT ON public.qa_reviews
  FOR EACH ROW EXECUTE FUNCTION public.populate_qa_review_integrity();

CREATE OR REPLACE FUNCTION public.prevent_qa_review_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'qa_reviews records are append-only and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_qa_reviews_immutable ON public.qa_reviews;
CREATE TRIGGER trg_qa_reviews_immutable
  BEFORE UPDATE OR DELETE ON public.qa_reviews
  FOR EACH ROW EXECUTE FUNCTION public.prevent_qa_review_mutation();

-- ----------------------------------------------------------------------------
-- 5. CERTIFICATE REVISION METADATA (ADDITIVE, NO AUTO-NUMBERING)
-- ----------------------------------------------------------------------------
ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS previous_certificate_id UUID REFERENCES public.certificates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revision_number INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'certificates_revision_number_positive'
      AND conrelid = 'public.certificates'::regclass
  ) THEN
    ALTER TABLE public.certificates
      ADD CONSTRAINT certificates_revision_number_positive CHECK (revision_number >= 1);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_certificates_previous
  ON public.certificates(previous_certificate_id)
  WHERE previous_certificate_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 6. OOT EVENTS: EXPLICIT POLICIES (RESTRICT DELETE TO ADMIN & MANAGER)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "oot_events_write_internal" ON public.oot_events;
DROP POLICY IF EXISTS "oot_events_insert_internal" ON public.oot_events;
DROP POLICY IF EXISTS "oot_events_update_internal" ON public.oot_events;
DROP POLICY IF EXISTS "oot_events_delete_admin_manager" ON public.oot_events;

CREATE POLICY "oot_events_insert_internal"
  ON public.oot_events FOR INSERT
  WITH CHECK (public.get_current_user_role() IN ('Admin', 'Manager', 'QA', 'Technician'));

CREATE POLICY "oot_events_update_internal"
  ON public.oot_events FOR UPDATE
  USING (public.get_current_user_role() IN ('Admin', 'Manager', 'QA', 'Technician'))
  WITH CHECK (public.get_current_user_role() IN ('Admin', 'Manager', 'QA', 'Technician'));

CREATE POLICY "oot_events_delete_admin_manager"
  ON public.oot_events FOR DELETE
  USING (public.is_admin_or_manager());

-- ----------------------------------------------------------------------------
-- 7. RELOAD POSTGREST SCHEMA CACHE
-- ----------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
