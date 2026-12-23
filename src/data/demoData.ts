import type {
  ActivityDataPoint,
  AppNotification,
  DashboardSummary,
  RecentWorkOrder,
  UserRole,
} from '../types/database';

/**
 * Illustrative demo records used STRICTLY for Client First Review when Supabase
 * credentials are not configured yet. Never loaded when Supabase is connected.
 * Note: Intentionally excludes calibration formulas, tolerances, uncertainty
 * calculations, official certificate numbers, or compliance claims.
 */

export const DEMO_DASHBOARD_SUMMARY: DashboardSummary = {
  total_instruments: 148,
  active_work_orders: 19,
  completed_calibrations: 312,
  upcoming_due: 14,
  overdue_instruments: 3,
  pending_qa_approvals: 6,
};

export const DEMO_ACTIVITY_12M: ActivityDataPoint[] = [
  { month: 'Jan 26', scheduled: 24, completed: 22 },
  { month: 'Feb 26', scheduled: 28, completed: 26 },
  { month: 'Mar 26', scheduled: 32, completed: 29 },
  { month: 'Apr 26', scheduled: 27, completed: 27 },
  { month: 'May 26', scheduled: 35, completed: 31 },
  { month: 'Jun 26', scheduled: 30, completed: 28 },
  { month: 'Jul 26', scheduled: 22, completed: 21 },
  { month: 'Aug 26', scheduled: 29, completed: 25 },
  { month: 'Sep 26', scheduled: 34, completed: 32 },
  { month: 'Oct 26', scheduled: 38, completed: 34 },
  { month: 'Nov 26', scheduled: 31, completed: 28 },
  { month: 'Dec 26', scheduled: 26, completed: 19 },
];

export const DEMO_ACTIVITY_6M: ActivityDataPoint[] = DEMO_ACTIVITY_12M.slice(-6);

export const DEMO_RECENT_WORK_ORDERS: RecentWorkOrder[] = [
  {
    id: 'demo-wo-001',
    reference_code: 'DEMO-WO-1042',
    status: 'pending_qa',
    priority: 'high',
    scheduled_date: '2026-12-18',
    due_date: '2026-12-24',
    created_at: '2026-12-15T08:30:00Z',
    customer: { name: 'Al-Yamamah Industrial Co.' },
    instrument: { name: 'Digital Pressure Gauge', asset_tag: 'DEMO-INS-014' },
    assigned_technician: { full_name: 'Faisal Al-Qahtani' },
  },
  {
    id: 'demo-wo-002',
    reference_code: 'DEMO-WO-1041',
    status: 'in_progress',
    priority: 'normal',
    scheduled_date: '2026-12-20',
    due_date: '2026-12-27',
    created_at: '2026-12-14T10:15:00Z',
    customer: { name: 'Riyadh Heavy Contracting' },
    instrument: { name: 'Torque Wrench (Hydraulic)', asset_tag: 'DEMO-INS-089' },
    assigned_technician: { full_name: 'Omar Al-Harbi' },
  },
  {
    id: 'demo-wo-003',
    reference_code: 'DEMO-WO-1040',
    status: 'completed',
    priority: 'normal',
    scheduled_date: '2026-12-12',
    due_date: '2026-12-19',
    created_at: '2026-12-10T07:45:00Z',
    customer: { name: 'Najd Utilities Services' },
    instrument: { name: 'Digital Multimeter', asset_tag: 'DEMO-INS-102' },
    assigned_technician: { full_name: 'Khalid Al-Dossary' },
  },
  {
    id: 'demo-wo-004',
    reference_code: 'DEMO-WO-1039',
    status: 'scheduled',
    priority: 'urgent',
    scheduled_date: '2026-12-23',
    due_date: '2026-12-26',
    created_at: '2026-12-09T13:20:00Z',
    customer: { name: 'Gulf Process Systems' },
    instrument: { name: 'Temperature Transmitter', asset_tag: 'DEMO-INS-047' },
    assigned_technician: { full_name: 'Faisal Al-Qahtani' },
  },
  {
    id: 'demo-wo-005',
    reference_code: 'DEMO-WO-1038',
    status: 'pending_qa',
    priority: 'normal',
    scheduled_date: '2026-12-11',
    due_date: '2026-12-21',
    created_at: '2026-12-08T09:10:00Z',
    customer: { name: 'Al-Yamamah Industrial Co.' },
    instrument: { name: 'Vernier Caliper', asset_tag: 'DEMO-INS-213' },
    assigned_technician: { full_name: 'Saad Al-Otaibi' },
  },
  {
    id: 'demo-wo-006',
    reference_code: 'DEMO-WO-1037',
    status: 'completed',
    priority: 'low',
    scheduled_date: '2026-12-05',
    due_date: '2026-12-15',
    created_at: '2026-12-03T11:00:00Z',
    customer: { name: 'Central Steel Works' },
    instrument: { name: 'Analytical Balance', asset_tag: 'DEMO-INS-061' },
    assigned_technician: { full_name: 'Omar Al-Harbi' },
  },
  {
    id: 'demo-wo-007',
    reference_code: 'DEMO-WO-1036',
    status: 'draft',
    priority: 'normal',
    scheduled_date: '2026-12-29',
    due_date: '2027-01-05',
    created_at: '2026-12-02T14:40:00Z',
    customer: { name: 'Riyadh Heavy Contracting' },
    instrument: { name: 'Infrared Thermometer', asset_tag: 'DEMO-INS-178' },
    assigned_technician: null,
  },
];

export const DEMO_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'demo-notif-1',
    title: 'Work order ready for QA review',
    message: 'DEMO-WO-1042 (Digital Pressure Gauge) was submitted for quality review.',
    category: 'QA Queue',
    is_read: false,
    created_at: '2026-12-22T09:15:00Z',
  },
  {
    id: 'demo-notif-2',
    title: 'Upcoming calibration due window',
    message: '14 registered instruments reach their recorded due date within 30 days.',
    category: 'Schedule',
    is_read: false,
    created_at: '2026-12-21T14:20:00Z',
  },
  {
    id: 'demo-notif-3',
    title: 'Overdue equipment alert',
    message: '3 instruments are currently past their recorded next due date.',
    category: 'Schedule',
    is_read: false,
    created_at: '2026-12-20T08:00:00Z',
  },
  {
    id: 'demo-notif-4',
    title: 'Work order completed',
    message: 'DEMO-WO-1040 (Digital Multimeter) was marked completed by Khalid Al-Dossary.',
    category: 'Work Orders',
    is_read: true,
    created_at: '2026-12-19T16:45:00Z',
  },
];

export interface DemoCustomer {
  id: string;
  name: string;
  contact: string;
  email: string;
  city: string;
  instrumentsCount: number;
  status: 'Active' | 'Inactive';
}

export const DEMO_CUSTOMERS: DemoCustomer[] = [
  {
    id: 'demo-cust-1',
    name: 'Al-Yamamah Industrial Co.',
    contact: 'Nasser Al-Shehri',
    email: 'ops@yamamah-demo.example',
    city: 'Riyadh',
    instrumentsCount: 46,
    status: 'Active',
  },
  {
    id: 'demo-cust-2',
    name: 'Riyadh Heavy Contracting',
    contact: 'Tariq Al-Ghamdi',
    email: 'fleet@rhc-demo.example',
    city: 'Riyadh',
    instrumentsCount: 38,
    status: 'Active',
  },
  {
    id: 'demo-cust-3',
    name: 'Najd Utilities Services',
    contact: 'Majed Al-Zahrani',
    email: 'lab@najd-demo.example',
    city: 'Al-Kharj',
    instrumentsCount: 29,
    status: 'Active',
  },
  {
    id: 'demo-cust-4',
    name: 'Gulf Process Systems',
    contact: 'Yousef Al-Mutairi',
    email: 'quality@gps-demo.example',
    city: 'Dammam',
    instrumentsCount: 21,
    status: 'Active',
  },
  {
    id: 'demo-cust-5',
    name: 'Central Steel Works',
    contact: 'Hamed Al-Subaie',
    email: 'maint@csw-demo.example',
    city: 'Riyadh',
    instrumentsCount: 14,
    status: 'Active',
  },
];

export interface DemoInstrument {
  id: string;
  assetTag: string;
  name: string;
  customer: string;
  category: string;
  location: string;
  nextDueDate: string;
  status: 'Active' | 'In Calibration' | 'Overdue' | 'Out of Service';
}

export const DEMO_INSTRUMENTS: DemoInstrument[] = [
  {
    id: 'demo-ins-1',
    assetTag: 'DEMO-INS-014',
    name: 'Digital Pressure Gauge',
    customer: 'Al-Yamamah Industrial Co.',
    category: 'Pressure',
    location: 'Riyadh Plant A',
    nextDueDate: '2026-12-24',
    status: 'In Calibration',
  },
  {
    id: 'demo-ins-2',
    assetTag: 'DEMO-INS-089',
    name: 'Torque Wrench (Hydraulic)',
    customer: 'Riyadh Heavy Contracting',
    category: 'Torque',
    location: 'Workshop Bay 2',
    nextDueDate: '2026-12-27',
    status: 'In Calibration',
  },
  {
    id: 'demo-ins-3',
    assetTag: 'DEMO-INS-102',
    name: 'Digital Multimeter',
    customer: 'Najd Utilities Services',
    category: 'Electrical',
    location: 'Substation 4',
    nextDueDate: '2027-06-15',
    status: 'Active',
  },
  {
    id: 'demo-ins-4',
    assetTag: 'DEMO-INS-047',
    name: 'Temperature Transmitter',
    customer: 'Gulf Process Systems',
    category: 'Temperature',
    location: 'Unit 3 Line',
    nextDueDate: '2026-12-18',
    status: 'Overdue',
  },
  {
    id: 'demo-ins-5',
    assetTag: 'DEMO-INS-213',
    name: 'Vernier Caliper',
    customer: 'Al-Yamamah Industrial Co.',
    category: 'Dimensional',
    location: 'Inspection Room',
    nextDueDate: '2026-12-29',
    status: 'Active',
  },
  {
    id: 'demo-ins-6',
    assetTag: 'DEMO-INS-061',
    name: 'Analytical Balance',
    customer: 'Central Steel Works',
    category: 'Mass',
    location: 'Materials Lab',
    nextDueDate: '2027-03-10',
    status: 'Active',
  },
];

export interface DemoReferenceStandard {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  serialRef: string;
  nextDueDate: string;
  status: 'Active' | 'Due Soon';
}

export const DEMO_REFERENCE_STANDARDS: DemoReferenceStandard[] = [
  {
    id: 'demo-ref-1',
    assetTag: 'DEMO-STD-001',
    name: 'Deadweight Tester Assembly',
    category: 'Pressure',
    serialRef: 'DEMO-SN-A1',
    nextDueDate: '2027-04-12',
    status: 'Active',
  },
  {
    id: 'demo-ref-2',
    assetTag: 'DEMO-STD-004',
    name: 'Precision Decade Resistance Box',
    category: 'Electrical',
    serialRef: 'DEMO-SN-B4',
    nextDueDate: '2027-01-19',
    status: 'Due Soon',
  },
  {
    id: 'demo-ref-3',
    assetTag: 'DEMO-STD-007',
    name: 'Dry-Block Temperature Calibrator',
    category: 'Temperature',
    serialRef: 'DEMO-SN-C7',
    nextDueDate: '2027-07-02',
    status: 'Active',
  },
  {
    id: 'demo-ref-4',
    assetTag: 'DEMO-STD-012',
    name: 'Reference Weight Set',
    category: 'Mass',
    serialRef: 'DEMO-SN-D2',
    nextDueDate: '2027-05-20',
    status: 'Active',
  },
];

export interface DemoCertificateRecord {
  id: string;
  documentRef: string;
  workOrderRef: string;
  instrument: string;
  customer: string;
  status: 'Pending QA' | 'Approved' | 'Issued';
  updatedAt: string;
}

export const DEMO_CERTIFICATES: DemoCertificateRecord[] = [
  {
    id: 'demo-cert-1',
    documentRef: 'DEMO-DOC-042',
    workOrderRef: 'DEMO-WO-1042',
    instrument: 'Digital Pressure Gauge',
    customer: 'Al-Yamamah Industrial Co.',
    status: 'Pending QA',
    updatedAt: '2026-12-22',
  },
  {
    id: 'demo-cert-2',
    documentRef: 'DEMO-DOC-040',
    workOrderRef: 'DEMO-WO-1040',
    instrument: 'Digital Multimeter',
    customer: 'Najd Utilities Services',
    status: 'Issued',
    updatedAt: '2026-12-19',
  },
  {
    id: 'demo-cert-3',
    documentRef: 'DEMO-DOC-037',
    workOrderRef: 'DEMO-WO-1037',
    instrument: 'Analytical Balance',
    customer: 'Central Steel Works',
    status: 'Issued',
    updatedAt: '2026-12-15',
  },
  {
    id: 'demo-cert-4',
    documentRef: 'DEMO-DOC-038',
    workOrderRef: 'DEMO-WO-1038',
    instrument: 'Vernier Caliper',
    customer: 'Al-Yamamah Industrial Co.',
    status: 'Pending QA',
    updatedAt: '2026-12-21',
  },
];

export interface DemoUserRecord {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  department: string;
  status: 'Active' | 'Invited';
}

export const DEMO_USERS: DemoUserRecord[] = [
  {
    id: 'demo-usr-1',
    fullName: 'Abdullah Al-Mansoor',
    email: 'admin@dtc-demo.example',
    role: 'Admin',
    department: 'Laboratory Management',
    status: 'Active',
  },
  {
    id: 'demo-usr-2',
    fullName: 'Reem Al-Sudairi',
    email: 'manager@dtc-demo.example',
    role: 'Manager',
    department: 'Operations',
    status: 'Active',
  },
  {
    id: 'demo-usr-3',
    fullName: 'Faisal Al-Qahtani',
    email: 'tech1@dtc-demo.example',
    role: 'Technician',
    department: 'Pressure & Temperature',
    status: 'Active',
  },
  {
    id: 'demo-usr-4',
    fullName: 'Omar Al-Harbi',
    email: 'tech2@dtc-demo.example',
    role: 'Technician',
    department: 'Torque & Mass',
    status: 'Active',
  },
  {
    id: 'demo-usr-5',
    fullName: 'Layla Al-Rashid',
    email: 'qa@dtc-demo.example',
    role: 'QA',
    department: 'Quality Assurance',
    status: 'Active',
  },
  {
    id: 'demo-usr-6',
    fullName: 'Nasser Al-Shehri',
    email: 'ops@yamamah-demo.example',
    role: 'Customer',
    department: 'Al-Yamamah Industrial Co.',
    status: 'Active',
  },
];

export interface DemoRoleAccount {
  role: UserRole;
  fullName: string;
  email: string;
  department: string;
  summary: string;
}

export const DEMO_ROLE_ACCOUNTS: Record<UserRole, DemoRoleAccount> = {
  Admin: {
    role: 'Admin',
    fullName: 'Abdullah Al-Mansoor',
    email: 'admin@dtc-demo.example',
    department: 'Laboratory Management',
    summary: 'All modules, user roles & settings',
  },
  Manager: {
    role: 'Manager',
    fullName: 'Reem Al-Sudairi',
    email: 'manager@dtc-demo.example',
    department: 'Operations',
    summary: 'Customers, jobs, reports & settings',
  },
  Technician: {
    role: 'Technician',
    fullName: 'Faisal Al-Qahtani',
    email: 'tech1@dtc-demo.example',
    department: 'Pressure & Temperature',
    summary: 'Work orders, schedule & testing',
  },
  QA: {
    role: 'QA',
    fullName: 'Layla Al-Rashid',
    email: 'qa@dtc-demo.example',
    department: 'Quality Assurance',
    summary: 'QA reviews, certificates & audit logs',
  },
  Customer: {
    role: 'Customer',
    fullName: 'Nasser Al-Shehri',
    email: 'ops@yamamah-demo.example',
    department: 'Al-Yamamah Industrial Co.',
    summary: 'Own instruments, jobs & certificates',
  },
};

