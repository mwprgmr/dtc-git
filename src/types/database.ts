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
  created_at: string;
  customer: { name: string } | null;
  instrument: { name: string; asset_tag: string | null } | null;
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
