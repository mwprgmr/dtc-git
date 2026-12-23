import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Copy,
  FileBadge2,
  FlaskConical,
  Gauge,
  ImageOff,
  Printer,
  QrCode,
  RotateCcw,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Sigma,
  X,
} from 'lucide-react';
import guideAdminImg from '../assets/images/guide_admin_setup_1798028494832.jpg';
import guideManagerImg from '../assets/images/guide_manager_work_order_1798028495821.jpg';
import guideTechImg from '../assets/images/guide_technician_bench_1798028497750.jpg';
import guideCalcImg from '../assets/images/guide_calculations_workspace_1798028498423.jpg';
import guideQaImg from '../assets/images/guide_qa_review_1798028496475.jpg';
import guideCertImg from '../assets/images/guide_certificate_qr_label_1798028498314.jpg';
import { useAuth } from '../context/AuthContext';
import { hasRoleAccess, NAVIGATION_ITEMS } from '../config/navigation';
import type { UserRole } from '../types/database';
import { Button } from '../components/ui/Button';

type RoleFilter = 'All' | UserRole;

interface FieldItem {
  name: string;
  requirement: 'Required' | 'Optional' | 'Auto' | 'Conditional';
  detail: string;
}

interface ChapterData {
  id: string;
  number: string;
  title: string;
  shortLabel: string;
  roles: UserRole[];
  routePath: string;
  routeLabel: string;
  navId?: string;
  sopRef?: string;
  icon: typeof BookOpen;
  summary: string;
  image?: {
    src: string;
    alt: string;
    caption: string;
  };
  steps: { title: string; detail: string }[];
  fields?: FieldItem[];
  tip: string;
  extra?: ReactNode;
}

const ROLE_FILTERS: RoleFilter[] = ['All', 'Admin', 'Manager', 'Technician', 'QA', 'Customer'];

const PROMOTE_SQL_SNIPPET = `-- Exact enum type is public.user_role ('Admin' | 'Manager' | 'Technician' | 'QA' | 'Customer')
UPDATE public.profiles
SET role = 'Manager'::public.user_role,
    is_active = TRUE
WHERE email = 'manager@your-company.com';

-- Verify active role assignments
SELECT id, email, full_name, role, is_active
FROM public.profiles
ORDER BY role, email;`;

const ROLE_MATRIX: {
  role: UserRole;
  primaryDuties: string;
  keyModules: string;
  restrictions: string;
}[] = [
  {
    role: 'Admin',
    primaryDuties: 'System setup, user role promotion, customer/instrument masters, work orders, QA oversight, certificate issuance, revisions, revocations, and lab settings.',
    keyModules: 'All modules (/users, /settings, /customers, /instruments, /work-orders, /testing, /reference-standards, /oot-management, /quality-management, /certificates, /reports)',
    restrictions: 'Do not delete issued audit evidence; revise or revoke certificates with recorded reason instead.',
  },
  {
    role: 'Manager',
    primaryDuties: 'Creates customers and instruments, schedules recalls, opens and assigns work orders, manages reference standards, reviews QA queue, issues/revises certificates, exports reports.',
    keyModules: '/customers, /instruments, /schedule, /work-orders, /testing, /reference-standards, /oot-management, /quality-management, /certificates, /reports, /settings',
    restrictions: 'Cannot manage user accounts or promote roles (/users is Admin-only). Self-QA review is blocked.',
  },
  {
    role: 'Technician',
    primaryDuties: 'Views schedules and assigned work orders, enters environmental conditions and calibration readings (As-Found / Adjustment / As-Left), logs OOT events, submits work orders for QA.',
    keyModules: '/customers (read), /instruments, /schedule, /work-orders, /testing, /reference-standards, /oot-management, /certificates (read)',
    restrictions: 'Cannot edit unassigned/closed work orders, cannot approve QA, and cannot issue or revoke certificates.',
  },
  {
    role: 'QA',
    primaryDuties: 'Performs independent review of pending QA work orders, verifies readings, standards, environmental logs, OOT/CAPA, and uncertainty budgets; approves/rejects and issues certificates.',
    keyModules: '/customers (read), /instruments, /schedule, /work-orders, /testing (review), /reference-standards, /oot-management, /quality-management, /certificates, /reports',
    restrictions: 'Independent review required — cannot QA-approve a work order calibrated by the same user account.',
  },
  {
    role: 'Customer',
    primaryDuties: 'Views own organization instruments, upcoming calibration due dates, work order progress, and downloads issued calibration certificates (plus public QR verification).',
    keyModules: '/instruments, /schedule, /work-orders, /certificates, /verify/:token',
    restrictions: 'Strictly isolated to own customer_id. Cannot view internal notes, draft certificates, raw testing workspace, or other customers.',
  },
];

const PRE_ISSUE_CHECKLIST = [
  { id: 'c1', label: 'Customer details, address, and asset serial number / ID match the physical instrument.' },
  { id: 'c2', label: 'Calibration work order status is Completed with an independent QA approval timestamp.' },
  { id: 'c3', label: 'Receipt condition, calibration location, and calibration procedure (SOP) are recorded.' },
  { id: 'c4', label: 'Environmental conditions (temperature, relative humidity, and pressure if applicable) are entered.' },
  { id: 'c5', label: 'All required calibration functions and measurement points have valid numerical readings.' },
  { id: 'c6', label: 'As-found readings, adjustments (if performed), and as-left readings are accurately separated.' },
  { id: 'c7', label: 'Tolerance limits, decision rule, and pass/fail status match manufacturer or customer spec.' },
  { id: 'c8', label: 'Expanded uncertainty (k, confidence level) is computed and reviewed where required.' },
  { id: 'c9', label: 'Reference standards used are linked, traceable, and valid (not expired) on the calibration date.' },
  { id: 'c10', label: 'Any As-Found OOT event is logged in OOT Management with documented customer notification.' },
];

const FAQ_ITEMS = [
  {
    id: 'faq-role',
    question: 'Why does my Manager, QA, or Technician login show "Customer" with empty screens?',
    answer:
      'Every new user created in Supabase Auth automatically receives the default "Customer" role via the database handle_new_user() trigger so unapproved signups cannot see laboratory records. An Admin must promote the account under User Management (/users) or run the SQL UPDATE statement on public.profiles using the exact enum type public.user_role.',
  },
  {
    id: 'faq-enum',
    question: 'Why did SQL fail with: type "public.app_role" does not exist?',
    answer:
      'The DTC database schema defines the role enum as public.user_role (values: Admin, Manager, Technician, QA, Customer). Always cast with ::public.user_role when updating profiles via the Supabase SQL Editor.',
  },
  {
    id: 'faq-pgrst',
    question: 'Why do I see PGRST205 or missing table/column errors after connecting Supabase?',
    answer:
      'Run the SQL migrations in strict order in the Supabase SQL Editor (starting with 20261222000001_initial_foundation.sql through 20261223000003_dtc_tc006_certificate_module.sql), then reload the schema cache so PostgREST sees all tables, columns, and functions.',
  },
  {
    id: 'faq-issue',
    question: 'Why is the "Generate Certificate" button disabled or returning a 400/403/409 error?',
    answer:
      'Certificates can only be issued by Admin, Manager, or QA after the work order receives an independent QA approval. Issuance is also blocked if mandatory fields (measurements, environmental conditions, customer/instrument linkage, or reference standards) are missing, or if an active issued certificate already exists for the same work order and revision (use Revise instead to create Rev N+1).',
  },
  {
    id: 'faq-tech-edit',
    question: 'Why can a Technician not save calibration readings on a work order?',
    answer:
      'Row-level security allows Technicians to edit readings only on active work orders assigned to them (status scheduled or in_progress). Once submitted (pending_qa) or approved (completed), editing locks until QA rejects/returns the work order back to in_progress.',
  },
  {
    id: 'faq-format',
    question: 'How do I switch certificate numbering between DTC/YY/XXXX and DTC YY MM XX?',
    answer:
      'Open Settings (/settings) as an Admin or Manager and update the Certificate Number Format template along with Form Code (DTC-TC-006/F02), Form Revision, Effective Date, and laboratory CR/VAT footer fields. Numbering is generated atomically on the server to prevent duplicates during concurrent issuance.',
  },
];

function GuidePhoto({
  src,
  alt,
  caption,
}: {
  src: string;
  alt: string;
  caption: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="mt-5 overflow-hidden rounded-sm border border-slate-200 bg-slate-50">
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100">
        {!failed ? (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400">
            <ImageOff className="h-7 w-7" />
            <span className="text-xs font-medium">Preview image unavailable</span>
          </div>
        )}
      </div>
      <figcaption className="border-t border-slate-200 bg-white px-4 py-2.5 text-xs leading-relaxed text-[#756E62]">
        {caption}
      </figcaption>
    </figure>
  );
}

function CopySqlBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mt-4 overflow-hidden rounded-sm border border-slate-200 bg-[#061829]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
        <span className="font-mono text-[11px] text-slate-300">Supabase SQL Editor · Role Promotion Helper</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-sm border border-white/20 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy SQL'}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function FormulaDiagram() {
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[
        { label: 'Error', expr: 'UUC − STD', note: 'Signed offset from reference' },
        { label: 'Correction', expr: 'STD − UUC', note: 'Added to UUC to reach nominal' },
        { label: 'Deviation', expr: '|UUC − STD|', note: 'Always positive magnitude' },
        { label: 'Accuracy %', expr: '(Error ÷ STD) × 100', note: 'Relative error percentage' },
      ].map((item) => (
        <div key={item.label} className="rounded-sm border border-slate-200 bg-[#F8FAFC] p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#756E62]">
            {item.label}
          </div>
          <div className="mt-1 font-mono text-sm font-semibold text-[#0B2B48] tabular-nums">
            {item.expr}
          </div>
          <div className="mt-1 text-xs text-slate-500">{item.note}</div>
        </div>
      ))}
    </div>
  );
}

function UncertaintyDiagram() {
  return (
    <div className="mt-4 overflow-x-auto rounded-sm border border-slate-200 bg-white">
      <div className="flex min-w-[640px] items-center justify-between gap-2 px-5 py-4 text-xs">
        {[
          { step: 'Type A + Type B', detail: 'Repeatability, STD cert, resolution, drift' },
          { step: 'Standard u(xᵢ)', detail: 'uᵢ = aᵢ ÷ divisor × cᵢ' },
          { step: 'Combined u꜀', detail: '√ Σ (cᵢ · uᵢ)²' },
          { step: 'Coverage Factor k', detail: 'Normal (k=2) or Student-t via νₑff' },
          { step: 'Expanded U', detail: 'U = k × u꜀ (≈95.45% confidence)' },
        ].map((box, idx, arr) => (
          <div key={box.step} className="flex flex-1 items-center gap-2">
            <div className="flex-1 rounded-sm border border-slate-200 bg-[#F4F6F8] px-3 py-2.5">
              <div className="font-mono text-[11px] font-semibold text-[#0B2B48]">{box.step}</div>
              <div className="mt-0.5 text-[11px] text-slate-600">{box.detail}</div>
            </div>
            {idx < arr.length - 1 && (
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function LifecycleDiagram() {
  const states = [
    { name: 'draft', desc: 'WO created, awaiting assignment' },
    { name: 'scheduled', desc: 'Tech assigned & date booked' },
    { name: 'in_progress', desc: 'Readings & env. data entered' },
    { name: 'pending_qa', desc: 'Submitted for independent review' },
    { name: 'completed', desc: 'QA approved, cert unlocked' },
  ];
  return (
    <div className="mt-4 overflow-x-auto rounded-sm border border-slate-200 bg-white">
      <div className="flex min-w-[600px] items-center justify-between gap-2 px-5 py-4">
        {states.map((st, idx) => (
          <div key={st.name} className="flex flex-1 items-center gap-2">
            <div className="flex-1 rounded-sm border border-slate-200 bg-[#F8FAFC] px-3 py-2">
              <div className="font-mono text-xs font-semibold text-[#0B2B48]">{st.name}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{st.desc}</div>
            </div>
            {idx < states.length - 1 && (
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            )}
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200 bg-[#F8FAFC] px-5 py-2 text-[11px] text-slate-600">
        Exception paths: QA rejection returns <span className="font-mono text-[#0B2B48]">pending_qa → in_progress</span> with comments. Cancelled jobs move to <span className="font-mono text-[#0B2B48]">cancelled</span> (audit-logged).
      </div>
    </div>
  );
}

function CertificateAnatomyDiagram() {
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-3">
      {[
        {
          page: 'Page 1 of N',
          title: 'Cover & Authorization',
          items: [
            'DTC logo, form code DTC-TC-006/F02 & CAL sticker',
            'Certificate #, customer, instrument, dates & env. log',
            'ISO 17025:2017 certification & decision rule summary',
            'QR verification code, QA approval & technician stamp blocks',
          ],
        },
        {
          page: 'Page 2+ of N',
          title: 'Test Result & Uncertainty',
          items: [
            'Continuation header (Cert #, Serial #, Cal/Due dates)',
            'Multi-function measurement table (Range, SetPoint, UUC)',
            'Correction, Lower/Upper limits, Expanded Uncertainty (k=2)',
            'Pass/Fail verdict per point + optional GUM budget notes',
          ],
        },
        {
          page: 'Final Page',
          title: 'Reference Standards Used',
          items: [
            'Snapshotted master standards table (ID, S/N, Cal/Due dates)',
            'Traceability chain statement (SI / NIST / national metrological)',
            'Calibrated By signature block & "End of Certificate" rule',
            'DTC Riyadh CR/VAT, Tel/Fax, email & accreditation footer',
          ],
        },
      ].map((p) => (
        <div key={p.page} className="rounded-sm border border-slate-200 bg-[#F8FAFC] p-4">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#D92014]">
            {p.page}
          </div>
          <div className="mt-1 font-display text-sm font-semibold text-[#0B2B48]">{p.title}</div>
          <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-600">
            {p.items.map((line) => (
              <li key={line} className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const CHAPTERS: ChapterData[] = [
  {
    id: 'ch-01',
    number: '01',
    title: 'Initial Setup, Users & Role Assignment',
    shortLabel: 'Setup & Users',
    roles: ['Admin'],
    routePath: '/users',
    routeLabel: 'Open User Management',
    navId: 'users',
    sopRef: 'ISO 17025 §6.2 · DTC-TC-006',
    icon: Settings,
    summary:
      'Create laboratory staff accounts in Supabase Auth, promote each account to its exact operational role, and configure DTC Riyadh certificate headers, CR/VAT footer data, and numbering rules before starting live jobs.',
    steps: [
      {
        title: 'Create accounts in Supabase Auth',
        detail:
          'Open Supabase Dashboard → Authentication → Users → Add User (with Auto Confirm enabled) for each Admin, Manager, Technician, QA engineer, and Customer portal user.',
      },
      {
        title: 'Assign laboratory roles (never leave staff as Customer)',
        detail:
          'New signups default to the Customer role via handle_new_user(). Sign in as your Admin account and open User Management (/users) to set Admin, Manager, Technician, QA, or link Customer accounts to their customer organization.',
      },
      {
        title: 'Configure Laboratory Profile & Certificate Settings',
        detail:
          'Open Settings (/settings) and verify Form Code (DTC-TC-006/F02), Form Revision, Effective Date, Certificate Number Format (DTC/YY/XXXX or DTC YY MM XX), CR/VAT numbers, Riyadh laboratory address, default decision rule, and public verification disclosure toggle.',
      },
      {
        title: 'Confirm database & storage readiness',
        detail:
          'Verify all migrations up to 20261223000003_dtc_tc006_certificate_module.sql are applied and that the private calibration-documents storage bucket exists for certificate PDFs.',
      },
    ],
    fields: [
      { name: 'role (public.user_role)', requirement: 'Required', detail: 'Exact enum: Admin, Manager, Technician, QA, or Customer.' },
      { name: 'customer_id', requirement: 'Conditional', detail: 'Required when role is Customer so portal users only see their own assets.' },
      { name: 'public_verify_show_customer', requirement: 'Optional', detail: 'Controls whether customer company name appears on public /verify/:token pages.' },
      { name: 'certificate_number_format', requirement: 'Required', detail: 'Controls atomic server-side numbering pattern (e.g., DTC/YY/XXXX or DTC YY MM XX).' },
    ],
    tip: 'If you promote your first Admin or Manager directly in SQL, always use ::public.user_role (not app_role) and confirm the user signs out and back in to refresh their session.',
    extra: <CopySqlBlock code={PROMOTE_SQL_SNIPPET} />,
  },
  {
    id: 'ch-02',
    number: '02',
    title: 'Customer Registration',
    shortLabel: 'Customers',
    roles: ['Admin', 'Manager'],
    routePath: '/customers',
    routeLabel: 'Open Customers',
    navId: 'customers',
    sopRef: 'DTC-TC-006 §8.2.4',
    icon: Building2,
    summary:
      'Register every client organization once so instruments, work orders, customer portal logins, and calibration certificates share a single clean source of truth.',
    image: {
      src: guideAdminImg,
      alt: 'Calibration administrator reviewing customer directory and instrument register on dual monitors in a Riyadh laboratory office.',
      caption: 'Illustrative workflow image — Admin and Manager maintain clean client accounts before registering customer assets.',
    },
    steps: [
      {
        title: 'Navigate to Customers and click Add Customer',
        detail:
          'Open the Customers module from the left navigation under Operations. Review existing entries first to avoid duplicate company names.',
      },
      {
        title: 'Enter legal company & contact information',
        detail:
          'Record the official legal company name exactly as it should print on the calibration certificate, along with primary contact name, email, phone, street address, city, and country.',
      },
      {
        title: 'Save and verify status',
        detail:
          'Save the record to make it selectable in Instrument Registration, Work Order Creation, and Customer Portal user linking.',
      },
      {
        title: 'Deactivate rather than delete linked records',
        detail:
          'If a client stops sending equipment, mark the customer inactive instead of deleting so historical certificates, work orders, and audit logs remain intact.',
      },
    ],
    fields: [
      { name: 'Company Name', requirement: 'Required', detail: 'Printed on Page 1 of the A4 certificate under Customer Name.' },
      { name: 'Address / City / Country', requirement: 'Required', detail: 'Displayed under Customer Address on DTC-TC-006/F02.' },
      { name: 'Contact Name / Email / Phone', requirement: 'Optional', detail: 'Internal coordination only — never exposed on public QR verification.' },
      { name: 'Active Status', requirement: 'Auto', detail: 'Defaults to active; controls availability for new jobs.' },
    ],
    tip: 'Double-check spelling of the customer legal name before issuing certificates — certificate records snapshot client details and cannot be silently overwritten afterward.',
  },
  {
    id: 'ch-03',
    number: '03',
    title: 'Instrument Registration & Technical Specs',
    shortLabel: 'Instruments',
    roles: ['Admin', 'Manager'],
    routePath: '/instruments',
    routeLabel: 'Open Instruments',
    navId: 'instruments',
    sopRef: 'DTC-TC-006 §8.2.6',
    icon: Gauge,
    summary:
      'Add each Unit Under Calibration (UUC) with complete identification, measurement range, resolution, accuracy specification, assigned SOP procedure, and recall interval.',
    steps: [
      {
        title: 'Open Instruments and click Register Instrument',
        detail:
          'Select the owning customer first. Every instrument must belong to an active customer record.',
      },
      {
        title: 'Enter nameplate identification',
        detail:
          'Fill in Asset Tag / ID No., Instrument Name/Description (e.g., True-RMS Multimeter), Manufacturer, Model No., Serial Number, Category, and physical Location.',
      },
      {
        title: 'Define metrological specifications',
        detail:
          'Enter Range (e.g., 0–1000 V DC), Resolution, Unit, Accuracy Class/Tolerance reference, and applicable Calibration Procedure (e.g., DTC-TC-011).',
      },
      {
        title: 'Set calibration interval for automatic recall tracking',
        detail:
          'Specify the interval in months (commonly 12 months). After each completed calibration, the system calculates and displays the updated calibration due date.',
      },
    ],
    fields: [
      { name: 'Customer', requirement: 'Required', detail: 'Owning organization for portal access isolation and certificates.' },
      { name: 'Asset Tag / ID No.', requirement: 'Required', detail: 'Internal or client tag printed on certificate ID # field.' },
      { name: 'Manufacturer / Model / S/N', requirement: 'Required', detail: 'Core traceability identifiers; printed on certificate and calibration label.' },
      { name: 'Calibration Interval (Months)', requirement: 'Required', detail: 'Drives upcoming due date reminders and Schedule filters.' },
      { name: 'Range & Resolution', requirement: 'Required', detail: 'Printed on Page 1 Specifications and used in uncertainty calculations.' },
    ],
    tip: 'If a manufacturer specifies "Full Range" or multi-function accuracy, document the exact manual reference in Specifications so Technicians apply the right tolerance table during testing.',
  },
  {
    id: 'ch-04',
    number: '04',
    title: 'Calibration Scheduling & Recall Tracking',
    shortLabel: 'Schedule',
    roles: ['Admin', 'Manager', 'Technician', 'QA', 'Customer'],
    routePath: '/schedule',
    routeLabel: 'Open Schedule',
    navId: 'schedule',
    sopRef: 'ISO 17025 §6.4',
    icon: CalendarClock,
    summary:
      'Monitor overdue equipment, upcoming 30/60-day calibration recalls, instruments currently in calibration, and out-of-service items from one date-driven queue.',
    steps: [
      {
        title: 'Filter by recall window',
        detail:
          'Switch between Overdue, Due ≤ 30 Days, Due ≤ 60 Days, In Calibration, or Out of Service views to prioritize laboratory capacity.',
      },
      {
        title: 'Review customer priority & serial details',
        detail:
          'Verify instrument location and previous calibration date before requesting pickup or scheduling an on-site visit.',
      },
      {
        title: 'Convert due assets into Work Orders',
        detail:
          'Admins and Managers open the Work Orders module to create calibration jobs for upcoming items and assign available Technicians.',
      },
    ],
    tip: 'Customer accounts can also view /schedule, filtered strictly to their own instruments so client QA managers can track renewals proactively.',
  },
  {
    id: 'ch-05',
    number: '05',
    title: 'Work Order Creation & Instrument Receipt',
    shortLabel: 'Work Orders',
    roles: ['Admin', 'Manager'],
    routePath: '/work-orders',
    routeLabel: 'Open Work Orders',
    navId: 'work-orders',
    sopRef: 'DTC-TC-006 §8.1',
    icon: ClipboardList,
    summary:
      'Open an auditable calibration job linking customer, instrument, assigned technician, receipt condition, calibration location, and target SOP procedure.',
    image: {
      src: guideManagerImg,
      alt: 'Laboratory manager reviewing calibration work orders, schedules, and technician assignments at a modern office desk.',
      caption: 'Illustrative workflow image — Managers dispatch jobs, assign qualified technicians, and track receipt-to-QA status.',
    },
    steps: [
      {
        title: 'Click New Work Order',
        detail:
          'Select the Customer, then pick one of that customer’s registered Instruments. The system validates that the instrument belongs to the selected customer.',
      },
      {
        title: 'Assign Technician & Calibration Procedure',
        detail:
          'Assign the qualified Technician, choose priority, scheduled date, calibration location (Lab Riyadh or On-Site), and record the controlling SOP procedure.',
      },
      {
        title: 'Log Item Condition upon Receipt',
        detail:
          'Inspect physical state (Good, Minor Wear, Damaged Display, Missing Probes) and record the receipt date. This prints directly on Page 1 of the certificate.',
      },
      {
        title: 'Move job to Scheduled / In Progress',
        detail:
          'Save the work order so it receives an atomic WO number and appears in the assigned Technician’s Calibration Testing queue.',
      },
    ],
    tip: 'Only assign Technicians who hold active Technician, Manager, or Admin roles. Assigning someone still on the default Customer role will prevent them from accessing /testing.',
    extra: <LifecycleDiagram />,
  },
  {
    id: 'ch-06',
    number: '06',
    title: 'Reference Standards & Traceability',
    shortLabel: 'Standards',
    roles: ['Admin', 'Manager', 'Technician', 'QA'],
    routePath: '/reference-standards',
    routeLabel: 'Open Reference Standards',
    navId: 'reference-standards',
    sopRef: 'DTC-TC-006 §7.7 & §8.2.8',
    icon: Scale,
    summary:
      'Maintain the registry of master calibrators, precision multimeters, decade boxes, and environmental loggers with unbroken traceability to SI / NIST / national standards.',
    steps: [
      {
        title: 'Register every master standard before use',
        detail:
          'Record ID No. (e.g., D-105), Description, Manufacturer/Model, Serial Number, Traceability Certificate #, Calibration Date, Due Date, and Accuracy/Uncertainty spec.',
      },
      {
        title: 'Check validity before linking to a work order',
        detail:
          'Never select an expired standard. Confirm its Due Date is strictly later than the work order’s calibration date.',
      },
      {
        title: 'Snapshot standards onto the work order',
        detail:
          'When a Technician or Manager attaches a reference standard in /testing, its key identifiers and certificate dates are snapshotted onto the job so future renewals never rewrite historical certificates.',
      },
    ],
    fields: [
      { name: 'ID No.', requirement: 'Required', detail: 'Lab asset code printed in the Reference Standard Used table.' },
      { name: 'Description & Cert #', requirement: 'Required', detail: 'Standard name and external/internal calibration certificate number.' },
      { name: 'Serial No.', requirement: 'Required', detail: 'Unique hardware serial number for audit verification.' },
      { name: 'Calibration / Due Date', requirement: 'Required', detail: 'Proves validity on the date the calibration was performed.' },
    ],
    tip: 'Remember to attach your calibrated Hygro-Thermometer (e.g., D-122) alongside electrical or pressure standards so environmental monitoring is also traceable on the final certificate page.',
  },
  {
    id: 'ch-07',
    number: '07',
    title: 'Calibration Execution Workspace',
    shortLabel: 'Testing',
    roles: ['Technician', 'Admin', 'Manager'],
    routePath: '/testing',
    routeLabel: 'Open Calibration Testing',
    navId: 'testing',
    sopRef: 'DTC-TC-006 §8.1 · Form F01',
    icon: FlaskConical,
    summary:
      'Record complete raw calibration observations inside the digital workbench — environmental conditions, linked standards, multi-function measurement points, as-found/as-left values, adjustments, notes, and attachments.',
    image: {
      src: guideTechImg,
      alt: 'Calibration technician in a lab coat testing a yellow digital multimeter connected to a precision benchtop calibrator.',
      caption: 'Illustrative workflow image — Technicians capture As-Found, Adjustment, and As-Left readings directly against traceable standards.',
    },
    steps: [
      {
        title: 'Select your assigned Work Order',
        detail:
          'Open Calibration Testing (/testing) and choose an active scheduled or in_progress job assigned to you. Confirm Identification details (Customer, Model, S/N, Receipt Condition).',
      },
      {
        title: 'Confirm Procedure & Attach Reference Standards',
        detail:
          'Select the governing calibration method (e.g., DTC-TC-011 / EURAMET cg-15) and link all master calibrators and environmental meters used during the session.',
      },
      {
        title: 'Record Environmental Conditions',
        detail:
          'Log Ambient Temperature (°C), Relative Humidity (%RH), and Barometric Pressure (if required by the SOP). Do not leave these blank — they are mandatory gates before certificate issuance.',
      },
      {
        title: 'Enter As-Found readings across all functions & points',
        detail:
          'Add each calibration function (e.g., AC Voltage @ 60 Hz, DC Voltage, Resistance, Capacitance, AC/DC Current, Frequency) with Range, SetPoint, Unit, and actual measured UUC readings.',
      },
      {
        title: 'Perform Adjustment & enter As-Left readings (if needed)',
        detail:
          'If an As-Found point fails or drifts, document the adjustment made and record a full fresh As-Left measurement set. Never overwrite As-Found data.',
      },
      {
        title: 'Save Draft or Submit for QA',
        detail:
          'Add technician remarks or supporting attachments (raw sheets, photos). Click Save Draft while working, then click Submit for QA when complete. Status changes to pending_qa and editing locks for independent review.',
      },
    ],
    tip: 'If the instrument behaves unexpectedly or fails As-Found limits, notify the customer before issuing the certificate (DTC-TC-006 §8.3.5) and open an OOT record immediately.',
  },
  {
    id: 'ch-08',
    number: '08',
    title: 'Calculations, Tolerance Limits & GUM Uncertainty',
    shortLabel: 'Calculations',
    roles: ['Technician', 'QA', 'Admin', 'Manager'],
    routePath: '/testing',
    routeLabel: 'Open Testing Workspace',
    navId: 'testing',
    sopRef: 'DTC-TC-006 §7.4–7.6 · ILAC P14',
    icon: Sigma,
    summary:
      'The workspace automatically evaluates signed errors, corrections, absolute deviations, tolerance conformance, and ISO/IEC Guide 98-3 (GUM) expanded measurement uncertainty.',
    image: {
      src: guideCalcImg,
      alt: 'Laptop screen displaying calibration measurement rows, error calculations, tolerance limits, and an uncertainty chart in a bright lab.',
      caption: 'Illustrative workflow image — Automated formulas reduce transcription mistakes and keep rounding consistent with DTC-TC-006.',
    },
    steps: [
      {
        title: 'Verify Tolerance Mode & Acceptance Criteria',
        detail:
          'Pick the correct limit rule per function: absolute (±value), percent_reading, percent_fs, explicit_range (Lower/Upper), or none (information-only). Never invent tolerances missing from the manufacturer or customer spec.',
      },
      {
        title: 'Inspect Error, Correction & Pass/Fail Verdict',
        detail:
          'Check every row’s computed Error, Correction, Lower Limit, Upper Limit, and Pass/Fail indicator. When guardbanding applies, confirm whether shared-risk or guarded decision rules are selected.',
      },
      {
        title: 'Complete the Uncertainty Budget (Type A & Type B)',
        detail:
          'Enter repeatability standard deviation (Type A) plus reference standard uncertainty, UUC resolution, drift, and environmental contributions (Type B) with distribution divisors and sensitivity coefficients (cᵢ).',
      },
      {
        title: 'Confirm Coverage Factor (k) & Expanded Uncertainty (U)',
        detail:
          'Review combined standard uncertainty (u꜀), effective degrees of freedom (νₑff), coverage factor (typically k = 2.0 for ~95.45% confidence), and expanded uncertainty U = k × u꜀.',
      },
    ],
    tip: 'Remember the sign convention in DTC-TC-006/F02: Correction = STD Reference Value − UUC Indicated Value. Double-check units (mV vs V, mA vs A, kΩ vs MΩ) across every row.',
    extra: (
      <>
        <FormulaDiagram />
        <UncertaintyDiagram />
      </>
    ),
  },
  {
    id: 'ch-09',
    number: '09',
    title: 'OOT (Out-of-Tolerance) & CAPA Workflow',
    shortLabel: 'OOT & CAPA',
    roles: ['Technician', 'QA', 'Manager', 'Admin'],
    routePath: '/oot-management',
    routeLabel: 'Open OOT Management',
    navId: 'oot-management',
    sopRef: 'ISO 17025 §7.10',
    icon: AlertTriangle,
    summary:
      'Log any instrument found outside permissible tolerance limits during calibration, assess customer impact, track root cause investigation, and close corrective/preventive actions cleanly.',
    steps: [
      {
        title: 'Open an OOT Event when As-Found fails',
        detail:
          'Link the affected work order and instrument, choose severity (minor, major, or critical), and document which measurement points exceeded limits.',
      },
      {
        title: 'Record Customer Impact & Notification',
        detail:
          'Document potential impact on previous customer measurements taken since the last valid calibration and log when the client was notified.',
      },
      {
        title: 'Assign Root Cause & CAPA Owner',
        detail:
          'Enter root cause findings, corrective action (adjustment, repair, or limited-use sticker), preventive action, responsible owner, and target due date.',
      },
      {
        title: 'Progress through QA review to closure',
        detail:
          'Advance status from open → under_review → closed only after QA confirms all corrective actions and re-test results are complete.',
      },
    ],
    tip: 'Never hide an As-Found failure by deleting readings after adjusting the device. Proper ISO 17025 traceability requires preserving As-Found OOT evidence and linking the CAPA record.',
  },
  {
    id: 'ch-10',
    number: '10',
    title: 'Independent QA Review & Approval',
    shortLabel: 'QA Review',
    roles: ['QA', 'Manager', 'Admin'],
    routePath: '/quality-management',
    routeLabel: 'Open Quality Management',
    navId: 'quality-management',
    sopRef: 'DTC-TC-006 §3.2 & §8.5',
    icon: ShieldCheck,
    summary:
      'An independent QA reviewer verifies measurement completeness, metrological traceability, environmental logs, uncertainty budgets, and decision rules before authorizing certificate issuance.',
    image: {
      src: guideQaImg,
      alt: 'Quality Assurance engineer reviewing calibration records alongside printed reference standard certificates on a clean laboratory desk.',
      caption: 'Illustrative workflow image — Independent QA approval separates calibration execution from certificate release.',
    },
    steps: [
      {
        title: 'Open the Pending QA Queue',
        detail:
          'Navigate to Quality Management (/quality-management) or filter Work Orders (/work-orders) by pending_qa status.',
      },
      {
        title: 'Verify independence rule',
        detail:
          'For compliance, the QA reviewer cannot be the same user who executed the calibration work order (self-review is blocked by the backend authorization rules).',
      },
      {
        title: 'Audit every mandatory section',
        detail:
          'Check customer/asset data, receipt condition, Temp/RH, every measurement point, As-Found/As-Left integrity, reference standard validity dates, OOT records, and expanded uncertainty.',
      },
      {
        title: 'Approve or Reject with documented reason',
        detail:
          'Click Approve to advance the work order to completed and unlock certificate generation. If errors exist, click Reject to return the job to in_progress with clear corrective comments — every decision is written to audit_logs.',
      },
    ],
    tip: 'Use the Pre-Issue Quality Gate Checklist at the bottom of this guide during QA reviews to keep every release consistent across all reviewers.',
  },
  {
    id: 'ch-11',
    number: '11',
    title: 'DTC-TC-006/F02 Certificate Generation, Revisions & Revocation',
    shortLabel: 'Certificates',
    roles: ['QA', 'Manager', 'Admin'],
    routePath: '/certificates',
    routeLabel: 'Open Certificates',
    navId: 'certificates',
    sopRef: 'Form DTC-TC-006/F02',
    icon: FileBadge2,
    summary:
      'Generate crisp, print-ready A4 PDF calibration certificates on the server, archive them securely in private Supabase Storage, and control revisions or revocations with full audit history.',
    image: {
      src: guideCertImg,
      alt: 'Flat lay of a printed A4 calibration certificate, digital multimeter with laminated calibration label, and smartphone showing verified checkmark.',
      caption: 'Illustrative workflow image showing the printed-cert, sticker, and QR verification workflow (actual generated PDFs use Dorar Tammam Contracting EST — Form DTC-TC-006/F02).',
    },
    steps: [
      {
        title: 'Initiate Certificate Generation',
        detail:
          'From a QA-approved work order (or Certificates page), open the Certificate Designer. Confirm all mandatory fields pass validation — missing readings, standards, or environmental logs block issuance.',
      },
      {
        title: 'Issue the Atomic PDF Certificate',
        detail:
          'Click Issue Certificate. The server atomically assigns a unique certificate number, generates a cryptographically random QR verification token (storing only its hash), renders the multi-page A4 DTC-TC-006/F02 PDF, uploads it to private Storage (calibration-documents), and records metadata. If upload fails, no misleading issued record is kept.',
      },
      {
        title: 'Preview, Download & Print via Signed URLs',
        detail:
          'Authorized users click Preview or Download PDF to fetch a short-lived signed URL (5-minute TTL). Never share raw signed URLs publicly — share the QR verification link instead.',
      },
      {
        title: 'Revise safely when corrections are needed',
        detail:
          'Never overwrite an issued certificate. Use Revise to create Rev N+1 with a mandatory revision reason; the previous certificate stays archived and automatically switches to superseded status.',
      },
      {
        title: 'Revoke with reason if invalidated',
        detail:
          'If a certificate must be withdrawn (e.g., recalled master standard or clerical discovery), click Revoke and enter the reason. Public QR scans immediately display Revoked status while keeping the full audit record.',
      },
    ],
    tip: 'Duplicate issuance for the exact same work order and revision is prevented automatically (409 conflict). Always open Revision History inside /certificates to review prior versions.',
    extra: <CertificateAnatomyDiagram />,
  },
  {
    id: 'ch-12',
    number: '12',
    title: 'QR Verification, Calibration Labels, Reports & Customer Portal',
    shortLabel: 'Labels & Portal',
    roles: ['Admin', 'Manager', 'Technician', 'QA', 'Customer'],
    routePath: '/reports',
    routeLabel: 'Open Reports',
    navId: 'reports',
    sopRef: 'Form DTC-TC-006/F03 · §8.4',
    icon: QrCode,
    summary:
      'Close the loop with tamper-evident public QR verification, laminated physical instrument stickers, exportable compliance reports, and self-service customer portal downloads.',
    steps: [
      {
        title: 'Verify any certificate via QR code (/verify/:token)',
        detail:
          'Scanning the QR code opens the public verification page showing non-sensitive status only: Certificate #, Status (Valid, Superseded, Revoked, or Not Found), Revision, Instrument description, Calibration & Due dates, and Customer Name only when public_verify_show_customer is enabled. Private PDFs, contact details, and raw readings are never exposed.',
      },
      {
        title: 'Print & Laminate Calibration Labels (DTC-TC-006/F03)',
        detail:
          'From Certificates or Work Orders, open Print Label and choose your stock size (50×25 mm, 75×40 mm, or 100×50 mm). Print, cover with laminating film per §8.4.2, and affix visibly onto the calibrated unit.',
      },
      {
        title: 'Review Instrument History & Export Reports',
        detail:
          'Managers, Admins, and QA use Reports (/reports) for calibration KPIs, due-date aging, OOT summaries, audit exports, and complete instrument calibration history CSV downloads.',
      },
      {
        title: 'Onboard Customers to the Self-Service Portal',
        detail:
          'Assign client contacts the Customer role linked to their customer_id in /users. Customers log in to view only their own equipment list, upcoming due dates, work order status, and issued certificate PDFs.',
      },
    ],
    tip: 'If a customer asks to hide their company name from public QR scans, toggle off public_verify_show_customer in Settings (/settings) — verification continues to confirm certificate authenticity without disclosing the client name.',
  },
];

export function UserGuidePage() {
  const { effectiveRole } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('All');
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleChapters = useMemo(() => {
    return CHAPTERS.filter((ch) => {
      const matchesRole = roleFilter === 'All' || ch.roles.includes(roleFilter);
      if (!matchesRole) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        ch.title,
        ch.summary,
        ch.sopRef ?? '',
        ch.routePath,
        ch.roles.join(' '),
        ch.tip,
        ...ch.steps.map((s) => `${s.title} ${s.detail}`),
        ...(ch.fields ?? []).map((f) => `${f.name} ${f.detail}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [normalizedQuery, roleFilter]);

  const visibleFaqs = useMemo(() => {
    if (!normalizedQuery) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (faq) =>
        faq.question.toLowerCase().includes(normalizedQuery) ||
        faq.answer.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const completedChecklistCount = PRE_ISSUE_CHECKLIST.filter((i) => checkedItems[i.id]).length;

  const canVisitNav = (navId?: string) => {
    if (!navId) return true;
    const item = NAVIGATION_ITEMS.find((n) => n.id === navId);
    if (!item) return false;
    return hasRoleAccess(effectiveRole, item.allowedRoles);
  };

  const scrollToChapter = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="dtc-guide-print space-y-8 pb-12">
      {/* Header */}
      <header className="rounded-sm border border-slate-200 bg-white p-6 md:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#756E62]">
              Dorar Tammam Contracting EST · ISO 17025:2017 · Form DTC-TC-006
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#0B2B48] md:text-3xl">
              Complete System User Guide
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              End-to-end operating instructions for the DTC Calibration Management System — from initial user setup and customer registration through calibration testing, uncertainty calculations, independent QA approval, DTC-TC-006/F02 PDF certificates, QR verification, labels, and the customer portal.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 print:hidden">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
              className="whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              Print Guide
            </Button>
          </div>
        </div>

        {/* Search & Role Filters */}
        <div className="mt-6 flex flex-col gap-3 border-t border-slate-200 pt-5 lg:flex-row lg:items-center lg:justify-between print:hidden">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search steps, formulas, errors, roles..."
              aria-label="Search user guide"
              className="w-full rounded-sm border border-slate-300 bg-white py-2 pl-9 pr-8 text-sm text-[#0B2B48] placeholder:text-slate-400 focus:border-[#0B2B48] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B2B48] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter guide by role">
            {ROLE_FILTERS.map((role) => {
              const active = roleFilter === role;
              return (
                <button
                  key={role}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setRoleFilter(role)}
                  className={`rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#0B2B48] bg-[#0B2B48] text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {role === 'All' ? 'All Roles' : role}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* End-to-End Visual Workflow Map */}
      <section className="rounded-sm border border-slate-200 bg-white p-5 md:p-6">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-base font-bold text-[#0B2B48]">
            End-to-End Calibration Workflow
          </h2>
          <span className="text-xs text-[#756E62] print:hidden">Select any step to jump directly</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {CHAPTERS.map((ch) => {
            const matched = visibleChapters.some((v) => v.id === ch.id);
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  if (!matched) {
                    setRoleFilter('All');
                    setSearchQuery('');
                    window.setTimeout(() => scrollToChapter(ch.id), 40);
                  } else {
                    scrollToChapter(ch.id);
                  }
                }}
                className={`group flex flex-col items-start rounded-sm border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                  matched
                    ? 'border-slate-200 bg-[#F8FAFC] hover:border-[#0B2B48] hover:bg-white'
                    : 'border-slate-100 bg-slate-50/50 opacity-55 hover:opacity-100'
                }`}
              >
                <span className="font-mono text-[11px] font-semibold text-[#D92014] tabular-nums">
                  {ch.number}
                </span>
                <span className="mt-0.5 text-xs font-semibold text-[#0B2B48] group-hover:underline">
                  {ch.shortLabel}
                </span>
                <span className="mt-1 text-[10px] text-[#756E62] truncate w-full">
                  {ch.roles.slice(0, 2).join(' · ')}
                  {ch.roles.length > 2 ? ` +${ch.roles.length - 2}` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Role Access & Responsibility Matrix */}
      <section className="overflow-hidden rounded-sm border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-base font-bold text-[#0B2B48]">
            Roles, Responsibilities & Access Boundaries
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Access is enforced both in the interface and by Supabase row-level security. New Auth signups always start as <span className="font-mono text-[#0B2B48]">Customer</span> until an Admin promotes them.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wide text-[#756E62]">
              <tr>
                <th className="px-6 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Primary Duties</th>
                <th className="px-4 py-3 font-semibold">Accessible Routes</th>
                <th className="px-6 py-3 font-semibold">Key Restrictions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ROLE_MATRIX.map((row) => (
                <tr key={row.role} className={effectiveRole === row.role ? 'bg-[#F3F1ED]/60' : 'bg-white'}>
                  <td className="px-6 py-3.5 align-top font-semibold text-[#0B2B48] whitespace-nowrap">
                    {row.role}
                    {effectiveRole === row.role && (
                      <div className="mt-0.5 text-[10px] font-medium text-[#D92014]">Current role</div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 align-top leading-relaxed text-slate-700">{row.primaryDuties}</td>
                  <td className="px-4 py-3.5 align-top font-mono text-[11px] leading-relaxed text-slate-600">
                    {row.keyModules}
                  </td>
                  <td className="px-6 py-3.5 align-top leading-relaxed text-slate-600">{row.restrictions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Chapters */}
      {visibleChapters.length === 0 ? (
        <div className="rounded-sm border border-slate-200 bg-white px-6 py-12 text-center">
          <BookOpen className="mx-auto h-6 w-6 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-[#0B2B48]">No matching chapters found</p>
          <p className="mt-1 text-xs text-slate-500">
            Try clearing your search keyword or switching back to All Roles.
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => {
              setSearchQuery('');
              setRoleFilter('All');
            }}
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleChapters.map((ch, idx) => {
            const Icon = ch.icon;
            const accessible = canVisitNav(ch.navId);
            const nextChapter = visibleChapters[idx + 1];

            return (
              <article
                key={ch.id}
                id={ch.id}
                className="scroll-mt-20 rounded-sm border border-slate-200 bg-white p-6 md:p-8"
              >
                <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 md:flex-row md:items-start md:justify-between">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-slate-200 bg-[#F8FAFC] text-[#0B2B48]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#756E62]">
                        <span className="font-mono font-semibold text-[#D92014] tabular-nums">
                          {ch.number}
                        </span>
                        <span>·</span>
                        <span className="font-medium text-[#0B2B48]">{ch.roles.join(' · ')}</span>
                        <span>·</span>
                        <span className="font-mono text-[11px]">{ch.routePath}</span>
                        {ch.sopRef && (
                          <>
                            <span>·</span>
                            <span>{ch.sopRef}</span>
                          </>
                        )}
                      </div>
                      <h2 className="mt-1 font-display text-xl font-bold text-[#0B2B48]">
                        {ch.title}
                      </h2>
                      <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600">
                        {ch.summary}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 print:hidden">
                    {accessible ? (
                      <Link
                        to={ch.routePath}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B2B48] transition-colors hover:border-[#0B2B48] hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        {ch.routeLabel}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    ) : (
                      <span className="inline-block text-xs text-[#756E62] whitespace-nowrap">
                        Requires {ch.roles.join(' / ')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Optional Demo Image */}
                {ch.image && (
                  <GuidePhoto
                    src={ch.image.src}
                    alt={ch.image.alt}
                    caption={ch.image.caption}
                  />
                )}

                {/* Numbered Procedure Steps */}
                <div className="mt-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#756E62]">
                    Step-by-Step Procedure
                  </h3>
                  <ol className="mt-3 divide-y divide-slate-100 rounded-sm border border-slate-200 bg-white">
                    {ch.steps.map((step, sIdx) => (
                      <li key={step.title} className="flex items-start gap-3.5 px-4 py-3.5">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-[#F4F6F8] font-mono text-xs font-semibold text-[#0B2B48] tabular-nums">
                          {sIdx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0B2B48]">{step.title}</div>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{step.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* Optional Key Fields Table */}
                {ch.fields && ch.fields.length > 0 && (
                  <div className="mt-6">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#756E62]">
                      Key Fields & Data Rules
                    </h3>
                    <div className="mt-2.5 overflow-x-auto rounded-sm border border-slate-200">
                      <table className="w-full min-w-[540px] text-left text-xs">
                        <thead className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] uppercase tracking-wide text-[#756E62]">
                          <tr>
                            <th className="px-4 py-2 font-semibold">Field</th>
                            <th className="px-4 py-2 font-semibold">Requirement</th>
                            <th className="px-4 py-2 font-semibold">Purpose</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {ch.fields.map((field) => (
                            <tr key={field.name}>
                              <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-[#0B2B48] whitespace-nowrap">
                                {field.name}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                                {field.requirement}
                              </td>
                              <td className="px-4 py-2.5 leading-relaxed text-slate-600">
                                {field.detail}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Chapter-specific Diagrams / SQL Block */}
                {ch.extra}

                {/* Operational Note & Next Step */}
                <div className="mt-6 flex flex-col gap-3 rounded-sm border border-slate-200 bg-[#F3F1ED]/55 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs leading-relaxed text-[#0B2B48]">
                    <span className="font-semibold">Operational note:</span> {ch.tip}
                  </p>
                  {nextChapter && (
                    <button
                      type="button"
                      onClick={() => scrollToChapter(nextChapter.id)}
                      className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#0B2B48] hover:text-[#D92014] whitespace-nowrap cursor-pointer print:hidden"
                    >
                      Next: {nextChapter.shortLabel}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Interactive Pre-Issue Quality Gate Checklist */}
      <section className="rounded-sm border border-slate-200 bg-white p-6 md:p-8 print:hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B2B48]">
              Pre-Issue Certificate Checklist
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Use this interactive check before QA approves or issues a DTC-TC-006/F02 certificate.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono text-xs font-semibold text-[#0B2B48] tabular-nums">
              {completedChecklistCount} / {PRE_ISSUE_CHECKLIST.length} checked
            </span>
            {completedChecklistCount > 0 && (
              <button
                type="button"
                onClick={() => setCheckedItems({})}
                className="inline-flex items-center gap-1 rounded-sm border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-slate-300 hover:text-[#0B2B48] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>
        <div className="mt-4 grid gap-2 md:grid-cols-2">
          {PRE_ISSUE_CHECKLIST.map((item) => {
            const isChecked = !!checkedItems[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  setCheckedItems((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                }
                aria-pressed={isChecked}
                className={`flex items-start gap-3 rounded-sm border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                  isChecked
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                    : 'border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-slate-300'
                }`}
              >
                {isChecked ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                ) : (
                  <span className="mt-0.5 h-4 w-4 shrink-0 rounded-sm border border-slate-300 bg-white" />
                )}
                <span className="leading-relaxed">{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Troubleshooting & FAQ */}
      <section className="rounded-sm border border-slate-200 bg-white p-6 md:p-8">
        <h2 className="font-display text-lg font-bold text-[#0B2B48]">
          Troubleshooting & Common Questions
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Direct answers to the most frequent setup, role permission, and certificate workflow issues.
        </p>

        {visibleFaqs.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No FAQ entries match your search filter.</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 rounded-sm border border-slate-200">
            {visibleFaqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div key={faq.id}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left text-sm font-semibold text-[#0B2B48] transition-colors hover:bg-slate-50 cursor-pointer"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                        isOpen ? 'rotate-180 text-[#0B2B48]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-slate-100 bg-[#F8FAFC] px-4 py-3.5 text-xs leading-relaxed text-slate-700">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
