-- ============================================================================
-- DTC Calibration Management System
-- Migration: 20261223000003_dtc_tc006_certificate_module.sql
-- Purpose:
--   Additive upgrade supporting the official DTC-TC-006/F02 Calibration
--   Certificate Generation Module:
--     1. Extend public.lab_settings with DTC-TC-006/F02 header/footer/numbering,
--        decision rule, and statement templates (no fabricated legal IDs).
--     2. Extend public.certificates with generated_by, form_code,
--        decision_rule_text, public_verify_show_customer, and
--        superseded_by_certificate_id.
--     3. Enforce duplicate-issuance prevention at the database level:
--        - Unique (work_order_id, revision_number) for non-revoked records.
--        - Case-insensitive unique document_reference when present.
--     4. Upgrade next_lab_number() to support PREFIX-YYYY-SEQ, DTC/YY/XXXX
--        (SOP DTC-TC-006 §8.2.2), and DTC YY MM XX formats atomically.
--     5. Upgrade verify_certificate_by_hash() to distinguish superseded vs
--        revoked certificates and honor public_verify_show_customer.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXTEND LAB SETTINGS FOR DTC-TC-006/F02 DOCUMENT CONTROL & FOOTER
-- ----------------------------------------------------------------------------
ALTER TABLE public.lab_settings
  ADD COLUMN IF NOT EXISTS form_code TEXT NOT NULL DEFAULT 'DTC-TC-006/F02',
  ADD COLUMN IF NOT EXISTS form_revision TEXT NOT NULL DEFAULT '00',
  ADD COLUMN IF NOT EXISTS form_effective_date TEXT NOT NULL DEFAULT '01 DEC 2024',
  ADD COLUMN IF NOT EXISTS certificate_number_format TEXT NOT NULL DEFAULT 'PREFIX-YYYY-SEQ',
  ADD COLUMN IF NOT EXISTS cr_number TEXT,
  ADD COLUMN IF NOT EXISTS vat_number TEXT,
  ADD COLUMN IF NOT EXISTS fax TEXT,
  ADD COLUMN IF NOT EXISTS main_office_address TEXT,
  ADD COLUMN IF NOT EXISTS decision_rule_default TEXT NOT NULL DEFAULT 'Simple acceptance: a measurement point is classified PASS when the reading falls within the specified lower and upper tolerance limits without guardband unless otherwise stated.',
  ADD COLUMN IF NOT EXISTS certification_statement_template TEXT NOT NULL DEFAULT 'Dorar Tammam Contracting Est. hereby certifies that the item identified above has been calibrated at the specified calibration points using reference standards with documented metrological traceability to SI units. Calibration results, associated data, and any special conditions apply strictly to the item as calibrated under the recorded environmental conditions.',
  ADD COLUMN IF NOT EXISTS stability_statement_template TEXT NOT NULL DEFAULT 'The readings given are the results at the time of calibration and do not carry implication regarding the long-term stability of the UUT.',
  ADD COLUMN IF NOT EXISTS public_verify_show_customer BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_lab_settings_cert_num_format'
  ) THEN
    ALTER TABLE public.lab_settings
      ADD CONSTRAINT chk_lab_settings_cert_num_format
      CHECK (certificate_number_format IN ('PREFIX-YYYY-SEQ', 'DTC/YY/XXXX', 'DTC YY MM XX'));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. EXTEND CERTIFICATES WITH AUDIT, REVISION LINK, AND DISCLOSURE CONTROLS
-- ----------------------------------------------------------------------------
ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS form_code TEXT NOT NULL DEFAULT 'DTC-TC-006/F02',
  ADD COLUMN IF NOT EXISTS decision_rule_text TEXT,
  ADD COLUMN IF NOT EXISTS public_verify_show_customer BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS superseded_by_certificate_id UUID REFERENCES public.certificates(id) ON DELETE SET NULL;

-- Backfill generated_by from qa_approved_by where missing so existing records show an issuer
UPDATE public.certificates
SET generated_by = qa_approved_by
WHERE generated_by IS NULL AND qa_approved_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_certificates_generated_by
  ON public.certificates(generated_by);

CREATE INDEX IF NOT EXISTS idx_certificates_superseded_by
  ON public.certificates(superseded_by_certificate_id);

-- Prevent duplicate active certificate issuance for the same work order & revision
-- (Created conditionally so migration fails gracefully with a clear notice only if
-- pre-existing duplicate rows must be resolved first.)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_certificates_unique_active_wo_rev'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.certificates
      WHERE status <> 'revoked'
      GROUP BY work_order_id, revision_number
      HAVING COUNT(*) > 1
    ) THEN
      CREATE UNIQUE INDEX idx_certificates_unique_active_wo_rev
        ON public.certificates (work_order_id, revision_number)
        WHERE status <> 'revoked';
    ELSE
      RAISE NOTICE 'Skipped idx_certificates_unique_active_wo_rev because duplicate active (work_order_id, revision_number) rows already exist.';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = 'idx_certificates_unique_document_ref'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.certificates
      WHERE document_reference IS NOT NULL AND length(trim(document_reference)) > 0
      GROUP BY lower(trim(document_reference))
      HAVING COUNT(*) > 1
    ) THEN
      CREATE UNIQUE INDEX idx_certificates_unique_document_ref
        ON public.certificates (lower(trim(document_reference)))
        WHERE document_reference IS NOT NULL AND length(trim(document_reference)) > 0;
    ELSE
      RAISE NOTICE 'Skipped idx_certificates_unique_document_ref because duplicate document_reference values already exist.';
    END IF;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. UPGRADE ATOMIC NUMBER ALLOCATOR (SUPPORTS DTC-TC-006 §8.2.2 FORMATS)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.next_lab_number(p_kind TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix TEXT;
  v_seq INTEGER;
  v_format TEXT;
  v_year4 TEXT := TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY');
  v_year2 TEXT := TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YY');
  v_month2 TEXT := TO_CHAR(NOW() AT TIME ZONE 'UTC', 'MM');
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
      RETURNING work_order_prefix, work_order_next_seq - 1
        INTO v_prefix, v_seq;
    RETURN format('%s-%s-%s', v_prefix, v_year4, LPAD(v_seq::TEXT, 5, '0'));
  ELSIF p_kind = 'certificate' THEN
    UPDATE public.lab_settings
      SET certificate_next_seq = certificate_next_seq + 1,
          updated_at = NOW()
      WHERE id = 1
      RETURNING certificate_prefix, certificate_next_seq - 1, certificate_number_format
        INTO v_prefix, v_seq, v_format;

    IF v_format = 'DTC/YY/XXXX' THEN
      RETURN format('%s/%s/%s', v_prefix, v_year2, LPAD(v_seq::TEXT, 4, '0'));
    ELSIF v_format = 'DTC YY MM XX' THEN
      RETURN format('%s %s %s %s', v_prefix, v_year2, v_month2, LPAD(v_seq::TEXT, 2, '0'));
    ELSE
      RETURN format('%s-%s-%s', v_prefix, v_year4, LPAD(v_seq::TEXT, 5, '0'));
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported number sequence kind: %', p_kind;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.next_lab_number(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.next_lab_number(TEXT) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. UPGRADE PUBLIC NON-PII VERIFICATION RPC (SUPERSEDED + DISCLOSURE CONTROL)
-- ----------------------------------------------------------------------------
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
    c.superseded_by_certificate_id,
    c.public_verify_show_customer,
    c.qr_enabled,
    i.name AS instrument_name,
    i.asset_tag AS instrument_asset_tag,
    i.manufacturer AS instrument_manufacturer,
    i.model AS instrument_model,
    i.serial_number AS instrument_serial_number,
    cu.name AS customer_organization,
    sup.document_reference AS superseded_by_reference
  INTO v_row
  FROM public.certificates c
  JOIN public.instruments i ON i.id = c.instrument_id
  JOIN public.customers cu ON cu.id = c.customer_id
  LEFT JOIN public.certificates sup ON sup.id = c.superseded_by_certificate_id
  WHERE c.verification_token_hash = lower(trim(p_token_hash))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'not_found');
  END IF;

  IF NOT v_row.qr_enabled THEN
    RETURN jsonb_build_object('valid', FALSE, 'reason', 'disabled');
  END IF;

  IF v_row.superseded_by_certificate_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'reason', 'superseded',
      'status', 'superseded',
      'document_reference', v_row.document_reference,
      'revision_number', v_row.revision_number,
      'revoked_at', v_row.revoked_at,
      'revocation_reason', v_row.revocation_reason,
      'superseded_by_reference', v_row.superseded_by_reference,
      'instrument_name', v_row.instrument_name
    );
  END IF;

  IF v_row.status = 'revoked' OR v_row.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'reason', 'revoked',
      'status', 'revoked',
      'document_reference', v_row.document_reference,
      'revision_number', v_row.revision_number,
      'revoked_at', v_row.revoked_at,
      'revocation_reason', v_row.revocation_reason,
      'instrument_name', v_row.instrument_name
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
    'customer_organization', CASE WHEN COALESCE(v_row.public_verify_show_customer, TRUE) THEN v_row.customer_organization ELSE NULL END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_certificate_by_hash(TEXT) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
