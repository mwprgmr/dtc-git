-- ============================================================================
-- DTC Calibration Management System
-- Dorar Tammam Contracting EST — Riyadh, Saudi Arabia
-- Migration: 20261223000002_workflow_rls_and_history_fix.sql
--
-- Scope (strictly additive — zero destructive drops/truncates/deletes):
--   1. Atomic SECURITY DEFINER trigger on public.certificates so issuing or
--      revising a certificate updates public.instruments.last_calibration_date,
--      next_due_date, and status ('active') identically for QA, Manager, and
--      Admin — without loosening broad UPDATE RLS on public.instruments.
--   2. Scoped SELECT policy on storage.objects so Customers can download PDFs
--      belonging ONLY to their own organization's issued certificates.
--   3. Explicit EXECUTE grants on RPCs used across the 10-step workflow and
--      PostgREST schema reload notification.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ATOMIC INSTRUMENT CALIBRATION HISTORY SYNC ON CERTIFICATE ISSUANCE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_instrument_on_certificate_issue()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cal_date DATE;
  v_due_date DATE;
  v_interval_months INTEGER;
BEGIN
  IF NEW.status <> 'issued' THEN
    RETURN NEW;
  END IF;

  -- On UPDATE, only run when status newly transitions to 'issued' or dates change
  IF TG_OP = 'UPDATE'
     AND OLD.status = 'issued'
     AND OLD.calibration_date IS NOT DISTINCT FROM NEW.calibration_date
     AND OLD.due_date IS NOT DISTINCT FROM NEW.due_date THEN
    RETURN NEW;
  END IF;

  SELECT calibration_interval_months
    INTO v_interval_months
    FROM public.instruments
   WHERE id = NEW.instrument_id;

  v_cal_date := COALESCE(NEW.calibration_date, (NEW.issued_at AT TIME ZONE 'UTC')::DATE, CURRENT_DATE);
  v_due_date := NEW.due_date;

  IF v_due_date IS NULL AND v_interval_months IS NOT NULL AND v_interval_months > 0 THEN
    v_due_date := (v_cal_date + make_interval(months => v_interval_months))::DATE;
  END IF;

  UPDATE public.instruments
     SET last_calibration_date = GREATEST(COALESCE(last_calibration_date, v_cal_date), v_cal_date),
         next_due_date = CASE
           WHEN last_calibration_date IS NULL OR v_cal_date >= last_calibration_date
             THEN COALESCE(v_due_date, next_due_date)
           ELSE next_due_date
         END,
         status = CASE
           WHEN status = 'retired' THEN 'retired'
           ELSE 'active'
         END,
         updated_at = NOW()
   WHERE id = NEW.instrument_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_certificates_sync_instrument ON public.certificates;
CREATE TRIGGER trg_certificates_sync_instrument
  AFTER INSERT OR UPDATE OF status, calibration_date, due_date ON public.certificates
  FOR EACH ROW EXECUTE FUNCTION public.sync_instrument_on_certificate_issue();

-- ----------------------------------------------------------------------------
-- 2. CUSTOMER PDF DOWNLOAD ACCESS (OWN ISSUED CERTIFICATES ONLY)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "storage_calibration_docs_read_customer_issued" ON storage.objects;
CREATE POLICY "storage_calibration_docs_read_customer_issued"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'calibration-documents'
    AND EXISTS (
      SELECT 1
      FROM public.certificates c
      WHERE c.storage_bucket = 'calibration-documents'
        AND c.storage_path = storage.objects.name
        AND c.status = 'issued'
        AND c.customer_id = public.get_current_user_customer_id()
    )
  );

-- ----------------------------------------------------------------------------
-- 3. EXPLICIT RPC EXECUTION GRANTS (IDEMPOTENT)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'verify_certificate_by_hash'
      AND pg_get_function_identity_arguments(p.oid) = 'p_token_hash text'
  ) THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.verify_certificate_by_hash(TEXT) TO anon, authenticated, service_role';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'next_lab_number'
      AND pg_get_function_identity_arguments(p.oid) = 'p_kind text'
  ) THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.next_lab_number(TEXT) FROM anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.next_lab_number(TEXT) TO authenticated, service_role';
  END IF;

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

NOTIFY pgrst, 'reload schema';
