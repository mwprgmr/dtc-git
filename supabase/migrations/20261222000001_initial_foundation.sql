-- ============================================================================
-- DTC Calibration Management System
-- Dorar Tammam Contracting EST — Riyadh, Saudi Arabia
-- Migration: 20261222000001_initial_foundation.sql
--
-- Scope: Application foundation schema, roles, Row Level Security (RLS),
--        Storage bucket configuration, and dashboard summary view/function.
-- Note:  Calibration test formulas, measurement tolerances, uncertainty
--        calculations, and certificate numbering rules are intentionally
--        deferred to future module migrations.
-- ============================================================================

-- Required extension for UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. ENUMERATED TYPES
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE public.user_role AS ENUM (
      'Admin',
      'Manager',
      'Technician',
      'QA',
      'Customer'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'work_order_status') THEN
    CREATE TYPE public.work_order_status AS ENUM (
      'draft',
      'scheduled',
      'in_progress',
      'pending_qa',
      'completed',
      'cancelled'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'instrument_status') THEN
    CREATE TYPE public.instrument_status AS ENUM (
      'active',
      'in_calibration',
      'out_of_service',
      'retired'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'record_priority') THEN
    CREATE TYPE public.record_priority AS ENUM (
      'low',
      'normal',
      'high',
      'urgent'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'certificate_status') THEN
    CREATE TYPE public.certificate_status AS ENUM (
      'draft',
      'pending_qa',
      'approved',
      'issued',
      'revoked'
    );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. UTILITY TRIGGER FOR updated_at
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. CORE TABLES
-- ----------------------------------------------------------------------------

-- Customers (client organizations)
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_person TEXT,
  email TEXT,
  phone TEXT,
  address TEXT,
  city TEXT,
  country TEXT NOT NULL DEFAULT 'Saudi Arabia',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- User Profiles (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  role public.user_role NOT NULL DEFAULT 'Customer',
  department TEXT,
  phone TEXT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Instruments Registry (foundation fields only)
CREATE TABLE IF NOT EXISTS public.instruments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  asset_tag TEXT,
  name TEXT NOT NULL,
  manufacturer TEXT,
  model TEXT,
  serial_number TEXT,
  category TEXT,
  location TEXT,
  calibration_interval_months INTEGER CHECK (calibration_interval_months IS NULL OR calibration_interval_months > 0),
  last_calibration_date DATE,
  next_due_date DATE,
  status public.instrument_status NOT NULL DEFAULT 'active',
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reference Standards Registry (foundation fields only)
CREATE TABLE IF NOT EXISTS public.reference_standards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_tag TEXT,
  name TEXT NOT NULL,
  manufacturer TEXT,
  model TEXT,
  serial_number TEXT,
  category TEXT,
  next_due_date DATE,
  status public.instrument_status NOT NULL DEFAULT 'active',
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Work Orders (foundation tracking only)
CREATE TABLE IF NOT EXISTS public.work_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  instrument_id UUID NOT NULL REFERENCES public.instruments(id) ON DELETE RESTRICT,
  assigned_technician_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  qa_reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status public.work_order_status NOT NULL DEFAULT 'draft',
  priority public.record_priority NOT NULL DEFAULT 'normal',
  scheduled_date DATE,
  due_date DATE,
  completed_at TIMESTAMPTZ,
  scope_notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Certificates Metadata (document storage pointers; no auto-numbering logic)
CREATE TABLE IF NOT EXISTS public.certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id UUID NOT NULL REFERENCES public.work_orders(id) ON DELETE RESTRICT,
  instrument_id UUID NOT NULL REFERENCES public.instruments(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  document_reference TEXT,
  storage_bucket TEXT NOT NULL DEFAULT 'calibration-documents',
  storage_path TEXT,
  status public.certificate_status NOT NULL DEFAULT 'draft',
  qa_approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  qa_approved_at TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  entity_type TEXT,
  entity_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Audit Logs (append-only trail)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. INDEXES
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_customer ON public.profiles(customer_id);
CREATE INDEX IF NOT EXISTS idx_instruments_customer ON public.instruments(customer_id);
CREATE INDEX IF NOT EXISTS idx_instruments_next_due ON public.instruments(next_due_date);
CREATE INDEX IF NOT EXISTS idx_instruments_status ON public.instruments(status);
CREATE INDEX IF NOT EXISTS idx_work_orders_customer ON public.work_orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_instrument ON public.work_orders(instrument_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_status ON public.work_orders(status);
CREATE INDEX IF NOT EXISTS idx_work_orders_technician ON public.work_orders(assigned_technician_id);
CREATE INDEX IF NOT EXISTS idx_work_orders_completed_at ON public.work_orders(completed_at);
CREATE INDEX IF NOT EXISTS idx_certificates_customer ON public.certificates(customer_id);
CREATE INDEX IF NOT EXISTS idx_certificates_status ON public.certificates(status);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications(recipient_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- ----------------------------------------------------------------------------
-- 5. UPDATED_AT TRIGGERS
-- ----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_instruments_updated_at ON public.instruments;
CREATE TRIGGER trg_instruments_updated_at
  BEFORE UPDATE ON public.instruments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_reference_standards_updated_at ON public.reference_standards;
CREATE TRIGGER trg_reference_standards_updated_at
  BEFORE UPDATE ON public.reference_standards
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_work_orders_updated_at ON public.work_orders;
CREATE TRIGGER trg_work_orders_updated_at
  BEFORE UPDATE ON public.work_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_certificates_updated_at ON public.certificates;
CREATE TRIGGER trg_certificates_updated_at
  BEFORE UPDATE ON public.certificates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. AUTH SIGN-UP PROFILE TRIGGER
--    New self-registered accounts always default to least-privilege 'Customer'.
--    Internal roles (Admin, Manager, Technician, QA) must be granted by an Admin.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    'Customer'::public.user_role
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 7. ROLE HELPER FUNCTIONS (SECURITY DEFINER WITH LOCKED search_path)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_current_user_customer_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT customer_id
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_internal_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.get_current_user_role() IN ('Admin', 'Manager', 'Technician', 'QA'),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_manager()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.get_current_user_role() IN ('Admin', 'Manager'),
    FALSE
  );
$$;

-- ----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reference_standards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "profiles_select_own_or_admin_manager"
  ON public.profiles FOR SELECT
  USING (
    id = auth.uid()
    OR public.is_internal_staff()
  );

CREATE POLICY "profiles_update_own_safe_fields"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
    AND customer_id IS NOT DISTINCT FROM (SELECT p.customer_id FROM public.profiles p WHERE p.id = auth.uid())
    AND is_active = (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid())
  );

CREATE POLICY "profiles_admin_manage_all"
  ON public.profiles FOR ALL
  USING (public.get_current_user_role() = 'Admin')
  WITH CHECK (public.get_current_user_role() = 'Admin');

-- Customers policies
CREATE POLICY "customers_select_staff_or_own_org"
  ON public.customers FOR SELECT
  USING (
    public.is_internal_staff()
    OR id = public.get_current_user_customer_id()
  );

CREATE POLICY "customers_write_admin_manager"
  ON public.customers FOR ALL
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- Instruments policies
CREATE POLICY "instruments_select_staff_or_own_org"
  ON public.instruments FOR SELECT
  USING (
    public.is_internal_staff()
    OR customer_id = public.get_current_user_customer_id()
  );

CREATE POLICY "instruments_write_admin_manager"
  ON public.instruments FOR ALL
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- Reference Standards policies (internal lab staff only)
CREATE POLICY "reference_standards_select_internal"
  ON public.reference_standards FOR SELECT
  USING (public.is_internal_staff());

CREATE POLICY "reference_standards_write_admin_manager"
  ON public.reference_standards FOR ALL
  USING (public.is_admin_or_manager())
  WITH CHECK (public.is_admin_or_manager());

-- Work Orders policies
CREATE POLICY "work_orders_select_staff_or_own_org"
  ON public.work_orders FOR SELECT
  USING (
    public.is_internal_staff()
    OR customer_id = public.get_current_user_customer_id()
  );

CREATE POLICY "work_orders_insert_admin_manager"
  ON public.work_orders FOR INSERT
  WITH CHECK (public.is_admin_or_manager());

CREATE POLICY "work_orders_update_authorized_roles"
  ON public.work_orders FOR UPDATE
  USING (
    public.is_admin_or_manager()
    OR (
      public.get_current_user_role() = 'Technician'
      AND assigned_technician_id = auth.uid()
    )
    OR public.get_current_user_role() = 'QA'
  )
  WITH CHECK (
    public.is_admin_or_manager()
    OR (
      public.get_current_user_role() = 'Technician'
      AND assigned_technician_id = auth.uid()
    )
    OR public.get_current_user_role() = 'QA'
  );

CREATE POLICY "work_orders_delete_admin"
  ON public.work_orders FOR DELETE
  USING (public.get_current_user_role() = 'Admin');

-- Certificates policies
CREATE POLICY "certificates_select_staff_or_issued_customer"
  ON public.certificates FOR SELECT
  USING (
    public.is_internal_staff()
    OR (
      customer_id = public.get_current_user_customer_id()
      AND status = 'issued'
    )
  );

CREATE POLICY "certificates_write_staff_qa_admin_manager"
  ON public.certificates FOR ALL
  USING (public.get_current_user_role() IN ('Admin', 'Manager', 'QA'))
  WITH CHECK (public.get_current_user_role() IN ('Admin', 'Manager', 'QA'));

-- Notifications policies
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  USING (recipient_id = auth.uid());

CREATE POLICY "notifications_update_own_read_flag"
  ON public.notifications FOR UPDATE
  USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

CREATE POLICY "notifications_insert_internal"
  ON public.notifications FOR INSERT
  WITH CHECK (public.is_internal_staff());

-- Audit logs policies (append-only for staff, read-only for Admin/QA/Manager)
CREATE POLICY "audit_logs_select_authorized"
  ON public.audit_logs FOR SELECT
  USING (public.get_current_user_role() IN ('Admin', 'Manager', 'QA'));

CREATE POLICY "audit_logs_insert_authenticated"
  ON public.audit_logs FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND actor_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 9. SUPABASE STORAGE BUCKET (PRIVATE)
-- ----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES ('calibration-documents', 'calibration-documents', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "storage_calibration_docs_read_staff"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'calibration-documents'
    AND public.is_internal_staff()
  );

CREATE POLICY "storage_calibration_docs_write_authorized"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'calibration-documents'
    AND public.get_current_user_role() IN ('Admin', 'Manager', 'Technician', 'QA')
  );

CREATE POLICY "storage_calibration_docs_update_authorized"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'calibration-documents'
    AND public.get_current_user_role() IN ('Admin', 'Manager', 'QA')
  );

CREATE POLICY "storage_calibration_docs_delete_admin"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'calibration-documents'
    AND public.get_current_user_role() = 'Admin'
  );

-- ----------------------------------------------------------------------------
-- 10. DASHBOARD SUMMARY RPC (SECURITY INVOKER RESPECTS CALLER RLS)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_dashboard_summary(p_due_window_days INTEGER DEFAULT 30)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_total_instruments BIGINT;
  v_active_work_orders BIGINT;
  v_completed_calibrations BIGINT;
  v_upcoming_due BIGINT;
  v_overdue_instruments BIGINT;
  v_pending_qa BIGINT;
BEGIN
  SELECT COUNT(*) INTO v_total_instruments
  FROM public.instruments
  WHERE status <> 'retired';

  SELECT COUNT(*) INTO v_active_work_orders
  FROM public.work_orders
  WHERE status IN ('draft', 'scheduled', 'in_progress', 'pending_qa');

  SELECT COUNT(*) INTO v_completed_calibrations
  FROM public.work_orders
  WHERE status = 'completed';

  SELECT COUNT(*) INTO v_upcoming_due
  FROM public.instruments
  WHERE status <> 'retired'
    AND next_due_date IS NOT NULL
    AND next_due_date >= CURRENT_DATE
    AND next_due_date <= (CURRENT_DATE + GREATEST(p_due_window_days, 1));

  SELECT COUNT(*) INTO v_overdue_instruments
  FROM public.instruments
  WHERE status <> 'retired'
    AND next_due_date IS NOT NULL
    AND next_due_date < CURRENT_DATE;

  SELECT COUNT(*) INTO v_pending_qa
  FROM public.work_orders
  WHERE status = 'pending_qa';

  RETURN jsonb_build_object(
    'total_instruments', v_total_instruments,
    'active_work_orders', v_active_work_orders,
    'completed_calibrations', v_completed_calibrations,
    'upcoming_due', v_upcoming_due,
    'overdue_instruments', v_overdue_instruments,
    'pending_qa_approvals', v_pending_qa
  );
END;
$$;
