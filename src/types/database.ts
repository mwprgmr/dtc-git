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

export type ToleranceMode =
  | 'none'
  | 'absolute'
  | 'percent_reading'
  | 'percent_fs'
  | 'explicit_range';

export type PointDirection = 'single' | 'up' | 'down';

export type AcceptanceResult = 'unrated' | 'pass' | 'fail' | 'marginal';

export type UncertaintyType = 'A' | 'B';

export type UncertaintyDistribution =
  | 'normal'
  | 'rectangular'
  | 'triangular'
  | 'u_shaped'
  | 'custom';

export type OotStatus = 'open' | 'under_review' | 'closed';

export type OotSeverity = 'minor' | 'major' | 'critical';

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

export interface LabSettingsRecord {
  id: number;
  company_name: string;
  lab_division: string;
  address: string;
  phone: string | null;
  fax?: string | null;
  email: string | null;
  website: string | null;
  cr_number?: string | null;
  vat_number?: string | null;
  main_office_address?: string | null;
  form_code?: string;
  form_revision?: string;
  form_effective_date?: string;
  work_order_prefix: string;
  work_order_next_seq: number;
  certificate_prefix: string;
  certificate_next_seq: number;
  certificate_number_format?: 'PREFIX-YYYY-SEQ' | 'DTC/YY/XXXX' | 'DTC YY MM XX';
  default_coverage_factor: number;
  default_guardband_percent: number;
  certificate_disclaimer: string;
  uncertainty_statement_template: string;
  decision_rule_default?: string;
  certification_statement_template?: string;
  stability_statement_template?: string;
  public_verify_show_customer?: boolean;
  default_signatory_name: string | null;
  default_signatory_title: string | null;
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
  measurement_range?: string | null;
  accuracy_class?: string | null;
  resolution?: string | null;
  unit_of_measure?: string | null;
  procedure_reference?: string | null;
  department?: string | null;
  recall_status?: string | null;
  location: string | null;
  calibration_interval_months: number | null;
  last_calibration_date: string | null;
  next_due_date: string | null;
  status: InstrumentStatus;
  notes: string | null;
  created_at: string;
  customer?: { name: string } | null;
}

export interface CalibrationFunctionRecord {
  id: string;
  work_order_id: string;
  name: string;
  unit: string;
  range_min: number | null;
  range_max: number | null;
  full_scale_value: number | null;
  tolerance_mode: ToleranceMode;
  tolerance_value: number | null;
  tolerance_percent: number | null;
  guardband_percent: number;
  sort_order: number;
  notes: string | null;
  created_at?: string;
}

export interface CalibrationMeasurement {
  id: string;
  work_order_id: string;
  function_id?: string | null;
  point_index?: number;
  direction?: PointDirection;
  reference_standard_id: string | null;
  parameter_name: string;
  unit: string;
  nominal_value: string | null;
  reference_value: string | null;
  indicated_value: string | null;
  as_found_indicated?: string | null;
  as_left_indicated?: string | null;
  error_as_found?: number | null;
  correction_as_found?: number | null;
  deviation_as_found?: number | null;
  error_as_left?: number | null;
  correction_as_left?: number | null;
  deviation_as_left?: number | null;
  lower_limit?: number | null;
  upper_limit?: number | null;
  pass_fail_as_found?: AcceptanceResult;
  pass_fail_as_left?: AcceptanceResult;
  expanded_uncertainty?: number | null;
  coverage_factor?: number | null;
  notes: string | null;
  recorded_by: string | null;
  recorded_at: string;
  reference_standard?: { name: string; asset_tag: string | null } | null;
}

export interface UncertaintyContributorRecord {
  id: string;
  work_order_id: string;
  function_id: string | null;
  source_name: string;
  uncertainty_type: UncertaintyType;
  distribution: UncertaintyDistribution;
  half_width_value: number;
  divisor: number;
  sensitivity_coeff: number;
  degrees_of_freedom: number | null;
  unit: string;
  standard_uncertainty: number | null;
  contribution_sq: number | null;
  notes: string | null;
  created_at?: string;
}

export interface CalibrationAttachmentRecord {
  id: string;
  work_order_id: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  storage_bucket: string;
  storage_path: string;
  category: string;
  uploaded_by: string | null;
  created_at: string;
}

export interface WorkOrderReferenceStandardLink {
  id: string;
  work_order_id: string;
  reference_standard_id: string;
  certificate_number_snapshot: string | null;
  due_date_snapshot: string | null;
  traceability_snapshot: string | null;
  linked_at: string;
  reference_standard?: ReferenceStandardRecord | null;
}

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
  severity?: OotSeverity;
  root_cause?: string | null;
  corrective_action?: string | null;
  preventive_action?: string | null;
  assigned_to?: string | null;
  due_date?: string | null;
  as_found_summary?: string | null;
  status: OotStatus;
  reported_by: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  instrument?: { name: string; asset_tag: string | null } | null;
  work_order?: { reference_code: string | null } | null;
  assignee?: { full_name: string } | null;
}

export interface CertificateLayoutConfig {
  showLogo?: boolean;
  showEnvironmental?: boolean;
  showReferenceStandards?: boolean;
  showAsFound?: boolean;
  showAsLeft?: boolean;
  showUncertainty?: boolean;
  showUncertaintyBudget?: boolean;
  showSignatures?: boolean;
  showQrVerification?: boolean;
  headerTitle?: string;
  headerSubtitle?: string;
  decisionRule?: string;
  uncertaintyStatement?: string;
  certificationStatement?: string;
  stabilityStatement?: string;
  disclaimer?: string;
}

export interface CertificateRecord {
  id: string;
  work_order_id: string;
  instrument_id: string;
  customer_id: string;
  document_reference: string | null;
  previous_certificate_id?: string | null;
  superseded_by_certificate_id?: string | null;
  revision_number?: number;
  revision_reason?: string | null;
  form_code?: string | null;
  decision_rule_text?: string | null;
  public_verify_show_customer?: boolean;
  calibration_date?: string | null;
  due_date?: string | null;
  authorized_signatory_name?: string | null;
  authorized_signatory_title?: string | null;
  layout_config?: CertificateLayoutConfig;
  storage_bucket: string;
  storage_path: string | null;
  verification_code_hint: string | null;
  qr_enabled: boolean;
  status: CertificateStatus;
  generated_by?: string | null;
  qa_approved_by: string | null;
  qa_approved_at: string | null;
  issued_at: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
  created_at: string;
  customer?: { name: string } | null;
  instrument?: { name: string; asset_tag: string | null; serial_number?: string | null; last_calibration_date?: string | null; next_due_date?: string | null } | null;
  work_order?: { reference_code: string | null } | null;
  generated_by_profile?: { full_name: string } | null;
  qa_approved_profile?: { full_name: string } | null;
}

export interface ReferenceStandardRecord {
  id: string;
  asset_tag: string | null;
  name: string;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  category: string | null;
  certificate_number?: string | null;
  traceability_source?: string | null;
  calibration_date?: string | null;
  measurement_range?: string | null;
  accuracy_spec?: string | null;
  uncertainty_statement?: string | null;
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
  calibration_date?: string | null;
  received_at?: string | null;
  received_condition?: string | null;
  procedure_reference?: string | null;
  environmental_temp_c?: number | null;
  environmental_rh_pct?: number | null;
  environmental_pressure_hpa?: number | null;
  environmental_notes?: string | null;
  as_found_status?: AcceptanceResult;
  as_left_status?: AcceptanceResult;
  adjustment_performed?: boolean;
  adjustment_notes?: string | null;
  technician_notes?: string | null;
  coverage_factor_k?: number | null;
  completed_at?: string | null;
  scope_notes?: string | null;
  customer_id?: string;
  instrument_id?: string;
  assigned_technician_id?: string | null;
  created_at: string;
  customer: { name: string; address?: string | null; city?: string | null; contact_person?: string | null } | null;
  instrument: {
    name: string;
    asset_tag: string | null;
    serial_number?: string | null;
    manufacturer?: string | null;
    model?: string | null;
    measurement_range?: string | null;
    accuracy_class?: string | null;
    resolution?: string | null;
    location?: string | null;
    calibration_interval_months?: number | null;
  } | null;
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
