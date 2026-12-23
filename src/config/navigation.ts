import type { ComponentType } from 'react';
import {
  LayoutDashboard,
  Building2,
  Gauge,
  CalendarClock,
  ClipboardList,
  FlaskConical,
  Scale,
  FileBadge2,
  AlertTriangle,
  ShieldCheck,
  BarChart3,
  Users,
  Settings,
  BookOpen,
} from 'lucide-react';
import type { UserRole } from '../types/database';

export interface NavItemConfig {
  id: string;
  label: string;
  path: string;
  icon: ComponentType<{ className?: string }>;
  allowedRoles: UserRole[];
  section: 'Operations' | 'Quality & Compliance' | 'Administration';
  description: string;
  databaseTable?: string;
}

export const ALL_ROLES: UserRole[] = ['Admin', 'Manager', 'Technician', 'QA', 'Customer'];

export const NAVIGATION_ITEMS: NavItemConfig[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    icon: LayoutDashboard,
    allowedRoles: ALL_ROLES,
    section: 'Operations',
    description: 'Overview of calibration operations, schedules, and approvals.',
  },
  {
    id: 'customers',
    label: 'Customers',
    path: '/customers',
    icon: Building2,
    allowedRoles: ['Admin', 'Manager', 'Technician', 'QA'],
    section: 'Operations',
    description: 'Client organizations, contacts, and account records.',
    databaseTable: 'public.customers',
  },
  {
    id: 'instruments',
    label: 'Instruments',
    path: '/instruments',
    icon: Gauge,
    allowedRoles: ALL_ROLES,
    section: 'Operations',
    description: 'Registered customer instruments, asset identifiers, and due dates.',
    databaseTable: 'public.instruments',
  },
  {
    id: 'schedule',
    label: 'Calibration Schedule',
    path: '/schedule',
    icon: CalendarClock,
    allowedRoles: ALL_ROLES,
    section: 'Operations',
    description: 'Upcoming calibration intervals and due-date planning.',
    databaseTable: 'public.instruments',
  },
  {
    id: 'work-orders',
    label: 'Work Orders',
    path: '/work-orders',
    icon: ClipboardList,
    allowedRoles: ALL_ROLES,
    section: 'Operations',
    description: 'Calibration job assignments, progress tracking, and lifecycle status.',
    databaseTable: 'public.work_orders',
  },
  {
    id: 'testing',
    label: 'Calibration Testing',
    path: '/testing',
    icon: FlaskConical,
    allowedRoles: ['Admin', 'Manager', 'Technician', 'QA'],
    section: 'Operations',
    description: 'Workspace reserved for calibration procedure execution and observation entry.',
  },
  {
    id: 'reference-standards',
    label: 'Reference Standards',
    path: '/reference-standards',
    icon: Scale,
    allowedRoles: ['Admin', 'Manager', 'Technician', 'QA'],
    section: 'Quality & Compliance',
    description: 'Internal laboratory reference standards registry and due dates.',
    databaseTable: 'public.reference_standards',
  },
  {
    id: 'certificates',
    label: 'Certificates',
    path: '/certificates',
    icon: FileBadge2,
    allowedRoles: ALL_ROLES,
    section: 'Quality & Compliance',
    description: 'Issued certificate document storage and QA approval records.',
    databaseTable: 'public.certificates',
  },
  {
    id: 'oot-management',
    label: 'OOT Management',
    path: '/oot-management',
    icon: AlertTriangle,
    allowedRoles: ['Admin', 'Manager', 'Technician', 'QA'],
    section: 'Quality & Compliance',
    description: 'Workspace reserved for out-of-tolerance event tracking and reviews.',
  },
  {
    id: 'quality-management',
    label: 'Quality Management',
    path: '/quality-management',
    icon: ShieldCheck,
    allowedRoles: ['Admin', 'Manager', 'QA'],
    section: 'Quality & Compliance',
    description: 'QA review queues, document control, and audit log oversight.',
    databaseTable: 'public.audit_logs',
  },
  {
    id: 'reports',
    label: 'Reports',
    path: '/reports',
    icon: BarChart3,
    allowedRoles: ['Admin', 'Manager', 'QA'],
    section: 'Quality & Compliance',
    description: 'Operational summaries and exportable laboratory reports.',
  },
  {
    id: 'users',
    label: 'User Management',
    path: '/users',
    icon: Users,
    allowedRoles: ['Admin'],
    section: 'Administration',
    description: 'Manage staff accounts, customer portal links, and role assignments.',
    databaseTable: 'public.profiles',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    allowedRoles: ['Admin', 'Manager'],
    section: 'Administration',
    description: 'System configuration, Supabase integration readiness, and lab profile.',
  },
  {
    id: 'user-guide',
    label: 'User Guide',
    path: '/user-guide',
    icon: BookOpen,
    allowedRoles: ALL_ROLES,
    section: 'Administration',
    description: 'Step-by-step operating guide covering Admin, Manager, Technician, QA, and Customer workflows.',
  },
];

export const ROLE_PERMISSIONS_SUMMARY: Record<UserRole, string[]> = {
  Admin: ['Full access to all modules', 'Manage user accounts and roles', 'View audit logs and system settings'],
  Manager: ['Manage customers, instruments, and work orders', 'Access reports and quality queues', 'View lab settings'],
  Technician: ['View assigned work orders and schedules', 'Access calibration testing workspace', 'View reference standards'],
  QA: ['Review pending QA work orders', 'Approve and issue certificates', 'Access OOT and audit oversight'],
  Customer: ['View organization instruments and due dates', 'Track work order status', 'Download issued certificates'],
};

export function hasRoleAccess(role: UserRole | null | undefined, allowedRoles: UserRole[]): boolean {
  if (!role) return false;
  if (role === 'Admin') return true;
  return allowedRoles.includes(role);
}
