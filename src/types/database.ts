export type UserRole = 'Admin' | 'Manager' | 'Technician' | 'QA' | 'Customer';

export type WorkOrderStatus =
  | 'draft'
  | 'scheduled'
  | 'in_progress'
  | 'pending_qa'
  | 'completed'
  | 'cancelled';

export type InstrumentStatus =
  | 'active'
  | 'in_calibration'
  | 'out_of_service'
  | 'retired';

export type RecordPriority = 'low' | 'normal' | 'high' | 'urgent';

export type CertificateStatus = 'draft' | 'pending_qa' | 'approved' | 'issued' | 'revoked';

export type QaDecision = 'approved' | 'rejected';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department: string | null;
  phone: string | null;
  customer_id: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string;
  is_active: boolean;
  created_at: string;
}

export interface InstrumentRecord {
  id: string;
  customer_id: string;
  asset_tag: string | null;
  name: string;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  category: string | null;
  location: string | null;
  calibration_interval_months: number | null;
  last_calibration_date: string | null;
  next_due_date: string | null;
  status: InstrumentStatus;
  notes: string | null;
  created_at: string;
  customer?: { name: string } | null;
}

export interface CalibrationMeasurement {
  id: string;
  work_order_id: string;
  reference_standard_id: string | null;
  parameter_name: string;
  unit: string;
  nominal_value: string | null;
  reference_value: string | null;
  indicated_value: string | null;
  notes: string | null;
  recorded_by: string | null;
  recorded_at: string;
  reference_standard?: { name: string; asset_tag: string | null } | null;
}

export type OotStatus = 'open' | 'under_review' | 'closed';

export interface QaReviewRecord {
  id: string;
  work_order_id: string;
  reviewer_id: string;
  decision: QaDecision;
  comments: string | null;
  is_independent?: boolean;
  reviewed_by_role?: UserRole | null;
  reviewed_at: string;
  reviewer?: { full_name: string; email: string } | null;
}

export interface OotEventRecord {
  id: string;
  work_order_id: string | null;
  instrument_id: string;
  description: string;
  impact_notes: string | null;
  status: OotStatus;
  reported_by: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  instrument?: { name: string; asset_tag: string | null } | null;
  work_order?: { reference_code: string | null } | null;
}

export interface CertificateRecord {
  id: string;
  work_order_id: string;
  instrument_id: string;
  customer_id: string;
  document_reference: string | null;
  previous_certificate_id?: string | null;
  revision_number?: number;
  storage_bucket: string;
  storage_path: string | null;
  verification_code_hint: string | null;
  qr_enabled: boolean;
  status: CertificateStatus;
  qa_approved_by: string | null;
  qa_approved_at: string | null;
  issued_at: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
  created_at: string;
  customer?: { name: string } | null;
  instrument?: { name: string; asset_tag: string | null } | null;
  work_order?: { reference_code: string | null } | null;
}

export interface ReferenceStandardRecord {
  id: string;
  asset_tag: string | null;
  name: string;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  category: string | null;
  next_due_date: string | null;
  status: InstrumentStatus;
  notes: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DashboardSummary {
  total_instruments: number;
  active_work_orders: number;
  completed_calibrations: number;
  upcoming_due: number;
  overdue_instruments: number;
  pending_qa_approvals: number;
}

export interface ActivityDataPoint {
  month: string;
  scheduled: number;
  completed: number;
}

export interface RecentWorkOrder {
  id: string;
  reference_code: string | null;
  status: WorkOrderStatus;
  priority: RecordPriority;
  scheduled_date: string | null;
  due_date: string | null;
  completed_at?: string | null;
  scope_notes?: string | null;
  customer_id?: string;
  instrument_id?: string;
  assigned_technician_id?: string | null;
  created_at: string;
  customer: { name: string } | null;
  instrument: { name: string; asset_tag: string | null; serial_number?: string | null } | null;
  assigned_technician: { full_name: string } | null;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

export interface ServerConfigStatus {
  supabaseConfigured: boolean;
  hasServiceRole: boolean;
  environment: string;
}

export interface SupabaseHealthStatus {
  envConfigured: boolean;
  reachable: boolean;
  schemaReady: boolean;
  message: string;
}
