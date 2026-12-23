import { supabase } from './supabase';
import {
  calculateNextDueDate,
  calculatePointMetrics,
  calculateUncertaintyBudget,
  summarizeAcceptance,
  type ToleranceMode,
  type UncertaintyDistribution,
} from './metrology';

/**
 * Authenticated browser-side Supabase fallback invoked ONLY when the Express
 * backend responds with 503 SUPABASE_NOT_CONFIGURED (for example on a hosted
 * build that injects VITE_SUPABASE_* into the browser bundle without setting
 * SUPABASE_URL / SUPABASE_ANON_KEY in the server runtime).
 *
 * Every query runs strictly under the signed-in user's JWT and PostgreSQL RLS.
 */
function throwIfError(err: { message?: string; code?: string; details?: string | null; hint?: string | null } | null) {
  if (!err) return;
  const e = new Error(err.message || 'Supabase request failed.') as Error & {
    status?: number;
    code?: string;
    details?: string;
    hint?: string;
  };
  e.status = 400;
  e.code = err.code;
  e.details = err.details || undefined;
  e.hint = err.hint || undefined;
  throw e;
}

async function getCurrentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.id || null;
}

async function logAuditDirect(
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata: Record<string, unknown> = {}
) {
  if (!supabase) return;
  try {
    const actorId = await getCurrentUserId();
    await supabase.from('audit_logs').insert({
      actor_id: actorId,
      action,
      entity_type: entityType,
      entity_id: entityId || null,
      metadata,
    });
  } catch {
    // Non-blocking audit attempt when backend is unconfigured
  }
}

export async function dispatchDirectSupabaseApi(
  rawPath: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body: unknown
): Promise<unknown | undefined> {
  if (!supabase) return undefined;

  const [pathname, queryString] = rawPath.split('?');
  const params = new URLSearchParams(queryString || '');
  const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  // ---- Health / Config ----
  if (pathname === '/api/health/supabase' && method === 'GET') {
    const [p, w] = await Promise.all([
      supabase.from('profiles').select('id').limit(1),
      supabase.from('work_orders').select('id').limit(1),
    ]);
    const err = p.error || w.error;
    return {
      envConfigured: true,
      reachable: !err || !err.message.toLowerCase().includes('fetch failed'),
      schemaReady: !err,
      message: err
        ? err.message
        : 'Connected directly via browser Supabase client (set SUPABASE_URL & SUPABASE_ANON_KEY on server for PDF generation).',
    };
  }

  // ---- Dashboard ----
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const dueDays = Math.min(365, Math.max(1, Number(params.get('dueWindowDays')) || 30));
    const { data, error } = await supabase.rpc('get_dashboard_summary', { p_due_window_days: dueDays });
    if (!error) {
      const obj = (data as Record<string, unknown> | null) || {};
      return {
        summary: {
          total_instruments: Number(obj.total_instruments ?? 0),
          active_work_orders: Number(obj.active_work_orders ?? 0),
          completed_calibrations: Number(obj.completed_calibrations ?? 0),
          upcoming_due: Number(obj.upcoming_due ?? 0),
          overdue_instruments: Number(obj.overdue_instruments ?? 0),
          pending_qa_approvals: Number(obj.pending_qa_approvals ?? 0),
        },
      };
    }
    if (error.code === 'PGRST202') {
      const today = new Date().toISOString().slice(0, 10);
      const dueEnd = new Date(Date.now() + dueDays * 86400000).toISOString().slice(0, 10);
      const [ti, aw, cw, ud, od, pq] = await Promise.all([
        supabase.from('instruments').select('id', { count: 'exact' }).neq('status', 'retired').limit(0),
        supabase
          .from('work_orders')
          .select('id', { count: 'exact' })
          .in('status', ['draft', 'scheduled', 'in_progress', 'pending_qa'])
          .limit(0),
        supabase.from('work_orders').select('id', { count: 'exact' }).eq('status', 'completed').limit(0),
        supabase
          .from('instruments')
          .select('id', { count: 'exact' })
          .neq('status', 'retired')
          .gte('next_due_date', today)
          .lte('next_due_date', dueEnd)
          .limit(0),
        supabase
          .from('instruments')
          .select('id', { count: 'exact' })
          .neq('status', 'retired')
          .lt('next_due_date', today)
          .limit(0),
        supabase.from('work_orders').select('id', { count: 'exact' }).eq('status', 'pending_qa').limit(0),
      ]);
      throwIfError(ti.error || aw.error || cw.error || ud.error || od.error || pq.error);
      return {
        summary: {
          total_instruments: ti.count ?? 0,
          active_work_orders: aw.count ?? 0,
          completed_calibrations: cw.count ?? 0,
          upcoming_due: ud.count ?? 0,
          overdue_instruments: od.count ?? 0,
          pending_qa_approvals: pq.count ?? 0,
        },
      };
    }
    throwIfError(error);
  }

  if (pathname === '/api/dashboard/activity' && method === 'GET') {
    const months = Math.min(24, Math.max(3, Number(params.get('months')) || 6));
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
    const { data, error } = await supabase
      .from('work_orders')
      .select('id, status, scheduled_date, completed_at, created_at')
      .gte('created_at', start.toISOString())
      .order('created_at', { ascending: true });
    throwIfError(error);
    const buckets = new Map<string, { month: string; scheduled: number; completed: number }>();
    for (let i = 0; i < months; i++) {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
      buckets.set(key, { month: label, scheduled: 0, completed: 0 });
    }
    for (const row of data || []) {
      if (row.created_at) {
        const rd = new Date(row.created_at);
        const b = buckets.get(`${rd.getUTCFullYear()}-${String(rd.getUTCMonth() + 1).padStart(2, '0')}`);
        if (b) b.scheduled += 1;
      }
      if (row.status === 'completed' && row.completed_at) {
        const cd = new Date(row.completed_at);
        const cb = buckets.get(`${cd.getUTCFullYear()}-${String(cd.getUTCMonth() + 1).padStart(2, '0')}`);
        if (cb) cb.completed += 1;
      }
    }
    return { activity: Array.from(buckets.values()) };
  }

  if (pathname === '/api/work-orders/recent' && method === 'GET') {
    const limit = Math.min(50, Math.max(1, Number(params.get('limit')) || 8));
    const { data, error } = await supabase
      .from('work_orders')
      .select(
        'id, reference_code, status, priority, scheduled_date, due_date, created_at, customer:customers(name), instrument:instruments(name, asset_tag), assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)'
      )
      .order('created_at', { ascending: false })
      .limit(limit);
    throwIfError(error);
    return { workOrders: data || [] };
  }

  if (pathname === '/api/notifications' && method === 'GET') {
    const uid = await getCurrentUserId();
    if (!uid) return { notifications: [] };
    const { data, error } = await supabase
      .from('notifications')
      .select('id, title, message, category, is_read, created_at')
      .eq('recipient_id', uid)
      .order('created_at', { ascending: false })
      .limit(15);
    throwIfError(error);
    return { notifications: data || [] };
  }

  let m = /^\/api\/notifications\/([^/]+)\/read$/.exec(pathname);
  if (m && method === 'PATCH') {
    const uid = await getCurrentUserId();
    const { data, error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', decodeURIComponent(m[1]))
      .eq('recipient_id', uid || '')
      .select('id, is_read')
      .single();
    throwIfError(error);
    return { notification: data };
  }

  // ---- Customers ----
  if (pathname === '/api/customers' && method === 'GET') {
    const { data, error } = await supabase
      .from('customers')
      .select('id, name, contact_person, email, phone, address, city, country, is_active, created_at')
      .order('name', { ascending: true });
    throwIfError(error);
    return { customers: data || [] };
  }
  if (pathname === '/api/customers' && method === 'POST') {
    const uid = await getCurrentUserId();
    const { data, error } = await supabase
      .from('customers')
      .insert({ ...payload, created_by: uid })
      .select()
      .single();
    throwIfError(error);
    await logAuditDirect('customer.created', 'customers', data.id, { name: data.name });
    return { customer: data };
  }
  m = /^\/api\/customers\/([^/]+)$/.exec(pathname);
  if (m && method === 'PATCH') {
    const id = decodeURIComponent(m[1]);
    const { data, error } = await supabase.from('customers').update(payload).eq('id', id).select().single();
    throwIfError(error);
    await logAuditDirect('customer.updated', 'customers', id);
    return { customer: data };
  }
  if (m && method === 'DELETE') {
    const id = decodeURIComponent(m[1]);
    const { error } = await supabase.from('customers').delete().eq('id', id);
    throwIfError(error);
    await logAuditDirect('customer.deleted', 'customers', id);
    return { deleted: true, id };
  }

  // ---- Instruments ----
  if (pathname === '/api/instruments' && method === 'GET') {
    const { data, error } = await supabase
      .from('instruments')
      .select('*, customer:customers(name)')
      .order('created_at', { ascending: false });
    throwIfError(error);
    return { instruments: data || [] };
  }
  if (pathname === '/api/instruments' && method === 'POST') {
    const uid = await getCurrentUserId();
    const insertData: Record<string, unknown> = { ...payload, created_by: uid };
    if (!insertData.next_due_date && insertData.last_calibration_date && insertData.calibration_interval_months) {
      insertData.next_due_date = calculateNextDueDate(
        String(insertData.last_calibration_date),
        Number(insertData.calibration_interval_months)
      );
    }
    const { data, error } = await supabase
      .from('instruments')
      .insert(insertData)
      .select('*, customer:customers(name)')
      .single();
    throwIfError(error);
    await logAuditDirect('instrument.created', 'instruments', data.id, { name: data.name });
    return { instrument: data };
  }
  m = /^\/api\/instruments\/([^/]+)\/history$/.exec(pathname);
  if (m && method === 'GET') {
    const id = decodeURIComponent(m[1]);
    const [instRes, woRes, certRes, ootRes] = await Promise.all([
      supabase.from('instruments').select('*, customer:customers(name)').eq('id', id).single(),
      supabase
        .from('work_orders')
        .select('*, customer:customers(name), assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)')
        .eq('instrument_id', id)
        .order('created_at', { ascending: false }),
      supabase.from('certificates').select('*').eq('instrument_id', id).order('created_at', { ascending: false }),
      supabase.from('oot_events').select('*').eq('instrument_id', id).order('created_at', { ascending: false }),
    ]);
    throwIfError(instRes.error || woRes.error || certRes.error || ootRes.error);
    return {
      instrument: instRes.data,
      workOrders: woRes.data || [],
      certificates: certRes.data || [],
      ootEvents: ootRes.data || [],
    };
  }
  m = /^\/api\/instruments\/([^/]+)$/.exec(pathname);
  if (m && method === 'PATCH') {
    const id = decodeURIComponent(m[1]);
    const { data, error } = await supabase
      .from('instruments')
      .update(payload)
      .eq('id', id)
      .select('*, customer:customers(name)')
      .single();
    throwIfError(error);
    await logAuditDirect('instrument.updated', 'instruments', id);
    return { instrument: data };
  }
  if (m && method === 'DELETE') {
    const id = decodeURIComponent(m[1]);
    const { error } = await supabase.from('instruments').delete().eq('id', id);
    throwIfError(error);
    await logAuditDirect('instrument.deleted', 'instruments', id);
    return { deleted: true, id };
  }

  // ---- Staff / Users ----
  if (pathname === '/api/staff/assignable' && method === 'GET') {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .in('role', ['Admin', 'Manager', 'Technician', 'QA'])
      .eq('is_active', true)
      .order('full_name', { ascending: true });
    throwIfError(error);
    return { staff: data || [] };
  }
  if (pathname === '/api/users' && method === 'GET') {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, role, department, phone, customer_id, is_active, created_at, updated_at')
      .order('created_at', { ascending: false });
    throwIfError(error);
    return { users: data || [] };
  }
  m = /^\/api\/users\/([^/]+)\/role$/.exec(pathname);
  if (m && method === 'PATCH') {
    const id = decodeURIComponent(m[1]);
    const { data, error } = await supabase
      .from('profiles')
      .update({ role: payload.role })
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return { user: data };
  }

  // ---- Lab Settings & Atomic Numbering ----
  if (pathname === '/api/lab-settings' && method === 'GET') {
    const { data, error } = await supabase.from('lab_settings').select('*').eq('id', 1).maybeSingle();
    throwIfError(error);
    return { settings: data };
  }
  if (pathname === '/api/lab-settings' && method === 'PATCH') {
    const uid = await getCurrentUserId();
    const { data, error } = await supabase
      .from('lab_settings')
      .upsert({ id: 1, ...payload, updated_by: uid })
      .select('*')
      .single();
    throwIfError(error);
    await logAuditDirect('lab_settings.updated', 'lab_settings');
    return { settings: data };
  }
  if (pathname === '/api/numbers/next' && method === 'POST') {
    const { data, error } = await supabase.rpc('next_lab_number', { p_kind: payload.kind });
    throwIfError(error);
    return { number: data };
  }

  // ---- Reference Standards ----
  if (pathname === '/api/reference-standards' && method === 'GET') {
    const { data, error } = await supabase
      .from('reference_standards')
      .select('*')
      .order('name', { ascending: true });
    throwIfError(error);
    return { referenceStandards: data || [] };
  }
  if (pathname === '/api/reference-standards' && method === 'POST') {
    const uid = await getCurrentUserId();
    const { data, error } = await supabase
      .from('reference_standards')
      .insert({ ...payload, created_by: uid })
      .select()
      .single();
    throwIfError(error);
    return { referenceStandard: data };
  }
  m = /^\/api\/reference-standards\/([^/]+)$/.exec(pathname);
  if (m && method === 'PATCH') {
    const id = decodeURIComponent(m[1]);
    const { data, error } = await supabase
      .from('reference_standards')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return { referenceStandard: data };
  }
  if (m && method === 'DELETE') {
    const id = decodeURIComponent(m[1]);
    const { error } = await supabase.from('reference_standards').delete().eq('id', id);
    throwIfError(error);
    return { deleted: true, id };
  }

  // ---- Work Orders ----
  if (pathname === '/api/work-orders' && method === 'GET') {
    const { data, error } = await supabase
      .from('work_orders')
      .select(
        '*, customer:customers(name), instrument:instruments(name, asset_tag, serial_number, calibration_interval_months), assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)'
      )
      .order('created_at', { ascending: false });
    throwIfError(error);
    return { workOrders: data || [] };
  }
  if (pathname === '/api/work-orders' && method === 'POST') {
    const uid = await getCurrentUserId();
    const { data, error } = await supabase
      .from('work_orders')
      .insert({ ...payload, created_by: uid, status: 'scheduled' })
      .select(
        '*, customer:customers(name), instrument:instruments(name, asset_tag), assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)'
      )
      .single();
    throwIfError(error);
    await logAuditDirect('work_order.created', 'work_orders', data.id, { reference_code: data.reference_code });
    return { workOrder: data };
  }
  m = /^\/api\/work-orders\/([^/]+)\/details$/.exec(pathname);
  if (m && method === 'GET') {
    const id = decodeURIComponent(m[1]);
    const [woRes, mRes, qRes] = await Promise.all([
      supabase
        .from('work_orders')
        .select(
          '*, customer:customers(name), instrument:instruments(name, asset_tag, serial_number, calibration_interval_months), assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)'
        )
        .eq('id', id)
        .single(),
      supabase
        .from('calibration_measurements')
        .select('*, reference_standard:reference_standards(name, asset_tag)')
        .eq('work_order_id', id)
        .order('recorded_at', { ascending: true }),
      supabase
        .from('qa_reviews')
        .select('*, reviewer:profiles(full_name, email)')
        .eq('work_order_id', id)
        .order('reviewed_at', { ascending: false }),
    ]);
    throwIfError(woRes.error || mRes.error || qRes.error);
    return { workOrder: woRes.data, measurements: mRes.data || [], qaReviews: qRes.data || [] };
  }
  m = /^\/api\/work-orders\/([^/]+)\/workspace$/.exec(pathname);
  if (m && method === 'GET') {
    const id = decodeURIComponent(m[1]);
    const [woRes, fnRes, mRes, stdRes, uncRes, attRes, qRes, certRes, settingsRes] = await Promise.all([
      supabase
        .from('work_orders')
        .select(
          '*, customer:customers(name, address, city, contact_person, phone, email), instrument:instruments(*), assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name, email)'
        )
        .eq('id', id)
        .single(),
      supabase.from('calibration_functions').select('*').eq('work_order_id', id).order('sort_order', { ascending: true }),
      supabase
        .from('calibration_measurements')
        .select('*, reference_standard:reference_standards(name, asset_tag)')
        .eq('work_order_id', id)
        .order('point_index', { ascending: true })
        .order('recorded_at', { ascending: true }),
      supabase
        .from('work_order_reference_standards')
        .select('*, reference_standard:reference_standards(*)')
        .eq('work_order_id', id),
      supabase
        .from('calibration_uncertainty_budgets')
        .select('*')
        .eq('work_order_id', id)
        .order('created_at', { ascending: true }),
      supabase
        .from('calibration_attachments')
        .select('*')
        .eq('work_order_id', id)
        .order('created_at', { ascending: false }),
      supabase
        .from('qa_reviews')
        .select('*, reviewer:profiles(full_name, email)')
        .eq('work_order_id', id)
        .order('reviewed_at', { ascending: false }),
      supabase
        .from('certificates')
        .select('id, document_reference, revision_number, status, issued_at, calibration_date, due_date, revoked_at, verification_code_hint')
        .eq('work_order_id', id)
        .order('created_at', { ascending: false }),
      supabase.from('lab_settings').select('*').eq('id', 1).maybeSingle(),
    ]);
    throwIfError(woRes.error || fnRes.error || mRes.error || stdRes.error || uncRes.error || attRes.error || qRes.error || certRes.error);
    const k = Number((woRes.data as Record<string, unknown> | null)?.coverage_factor_k ?? settingsRes.data?.default_coverage_factor ?? 2);
    const budget = calculateUncertaintyBudget(
      (uncRes.data || []).map((r) => ({
        id: r.id,
        source_name: r.source_name,
        uncertainty_type: r.uncertainty_type,
        distribution: r.distribution as UncertaintyDistribution,
        half_width_value: Number(r.half_width_value),
        divisor: Number(r.divisor),
        sensitivity_coeff: Number(r.sensitivity_coeff),
        degrees_of_freedom: r.degrees_of_freedom !== null ? Number(r.degrees_of_freedom) : null,
      })),
      k
    );
    return {
      workOrder: woRes.data,
      functions: fnRes.data || [],
      measurements: mRes.data || [],
      linkedStandards: stdRes.data || [],
      uncertaintyContributors: uncRes.data || [],
      uncertaintySummary: budget,
      attachments: attRes.data || [],
      qaReviews: qRes.data || [],
      certificates: certRes.data || [],
      labSettings: settingsRes.data || null,
    };
  }
  if (m && method === 'PATCH') {
    const id = decodeURIComponent(m[1]);
    const uid = await getCurrentUserId();
    const updateData: Record<string, unknown> = { ...payload };
    if (updateData.received_at === '') updateData.received_at = null;
    if (updateData.calibration_date === '') updateData.calibration_date = null;
    if (updateData.due_date === '') updateData.due_date = null;
    if (updateData.received_at) updateData.received_by = uid;
    if (updateData.status === undefined) delete updateData.status;
    const { data, error } = await supabase.from('work_orders').update(updateData).eq('id', id).select().single();
    throwIfError(error);
    await logAuditDirect('work_order.workspace_saved', 'work_orders', id, { fields: Object.keys(updateData) });
    return { workOrder: data };
  }
  m = /^\/api\/work-orders\/([^/]+)\/functions$/.exec(pathname);
  if (m && method === 'POST') {
    const workOrderId = decodeURIComponent(m[1]);
    const { data, error } = await supabase
      .from('calibration_functions')
      .insert({ ...payload, work_order_id: workOrderId })
      .select()
      .single();
    throwIfError(error);
    return { fn: data };
  }
  m = /^\/api\/work-orders\/([^/]+)\/measurements$/.exec(pathname);
  if (m && method === 'POST') {
    const workOrderId = decodeURIComponent(m[1]);
    const uid = await getCurrentUserId();
    const { data, error } = await supabase
      .from('calibration_measurements')
      .insert({ ...payload, work_order_id: workOrderId, recorded_by: uid })
      .select('*, reference_standard:reference_standards(name, asset_tag)')
      .single();
    throwIfError(error);
    return { measurement: data };
  }
  m = /^\/api\/work-orders\/([^/]+)\/measurements\/batch$/.exec(pathname);
  if (m && method === 'PUT') {
    const workOrderId = decodeURIComponent(m[1]);
    const uid = await getCurrentUserId();
    const defaultFnId = (payload.function_id as string | null | undefined) || null;
    const points = (Array.isArray(payload.points) ? payload.points : []) as Array<Record<string, unknown>>;

    const { data: functions, error: fnErr } = await supabase
      .from('calibration_functions')
      .select('*')
      .eq('work_order_id', workOrderId);
    throwIfError(fnErr);

    const fnMap = new Map<string, Record<string, unknown>>();
    for (const fn of functions || []) {
      fnMap.set(fn.id as string, fn as Record<string, unknown>);
    }

    const prepared = points.map((pt, idx) => {
      const resolvedFnId = (pt.function_id as string | null | undefined) ?? defaultFnId ?? null;
      const fnSpec = resolvedFnId ? fnMap.get(resolvedFnId) : undefined;
      const hasExplicitLimits =
        pt.lower_limit !== null && pt.lower_limit !== undefined && pt.lower_limit !== '' &&
        pt.upper_limit !== null && pt.upper_limit !== undefined && pt.upper_limit !== '';
      const mode: ToleranceMode =
        ((fnSpec?.tolerance_mode as ToleranceMode) || (hasExplicitLimits ? 'explicit_range' : 'none'));

      const calc = calculatePointMetrics({
        nominal: (pt.nominal_value as string | number | null) ?? null,
        reference: (pt.reference_value as string | number | null) ?? null,
        asFound: (pt.as_found_indicated as string | number | null) ?? (pt.indicated_value as string | number | null) ?? null,
        asLeft: (pt.as_left_indicated as string | number | null) ?? null,
        tolerance: {
          mode,
          toleranceValue: fnSpec?.tolerance_value !== null && fnSpec?.tolerance_value !== undefined ? Number(fnSpec.tolerance_value) : null,
          tolerancePercent: fnSpec?.tolerance_percent !== null && fnSpec?.tolerance_percent !== undefined ? Number(fnSpec.tolerance_percent) : null,
          fullScaleValue: fnSpec?.full_scale_value !== null && fnSpec?.full_scale_value !== undefined ? Number(fnSpec.full_scale_value) : null,
          explicitLower: pt.lower_limit !== null && pt.lower_limit !== undefined && pt.lower_limit !== '' ? Number(pt.lower_limit) : null,
          explicitUpper: pt.upper_limit !== null && pt.upper_limit !== undefined && pt.upper_limit !== '' ? Number(pt.upper_limit) : null,
          guardbandPercent: Number(fnSpec?.guardband_percent ?? 0),
        },
      });
      return {
        ...(pt.id ? { id: String(pt.id) } : {}),
        work_order_id: workOrderId,
        function_id: resolvedFnId,
        point_index: Number(pt.point_index ?? idx),
        direction: (pt.direction as string) || 'single',
        parameter_name: String(pt.parameter_name || `Point ${idx + 1}`),
        unit: String(pt.unit || fnSpec?.unit || ''),
        nominal_value: pt.nominal_value ? String(pt.nominal_value) : null,
        reference_value: pt.reference_value ? String(pt.reference_value) : null,
        indicated_value: pt.as_left_indicated ? String(pt.as_left_indicated) : pt.as_found_indicated ? String(pt.as_found_indicated) : null,
        as_found_indicated: pt.as_found_indicated ? String(pt.as_found_indicated) : null,
        as_left_indicated: pt.as_left_indicated ? String(pt.as_left_indicated) : null,
        error_as_found: calc.errorAsFound,
        correction_as_found: calc.correctionAsFound,
        deviation_as_found: calc.deviationAsFound,
        error_as_left: calc.errorAsLeft,
        correction_as_left: calc.correctionAsLeft,
        deviation_as_left: calc.deviationAsLeft,
        lower_limit: calc.lowerLimit,
        upper_limit: calc.upperLimit,
        pass_fail_as_found: calc.passFailAsFound,
        pass_fail_as_left: calc.passFailAsLeft,
        expanded_uncertainty:
          pt.expanded_uncertainty !== null && pt.expanded_uncertainty !== undefined && pt.expanded_uncertainty !== ''
            ? Number(pt.expanded_uncertainty)
            : null,
        coverage_factor:
          pt.coverage_factor !== null && pt.coverage_factor !== undefined && pt.coverage_factor !== ''
            ? Number(pt.coverage_factor)
            : null,
        reference_standard_id: pt.reference_standard_id ? String(pt.reference_standard_id) : null,
        notes: pt.notes ? String(pt.notes) : null,
        recorded_by: uid,
      };
    });

    const toUpdate = prepared.filter((r) => 'id' in r && r.id);
    const toInsert = prepared.filter((r) => !('id' in r) || !r.id);

    for (const row of toUpdate) {
      const { id, ...fields } = row as Record<string, unknown> & { id: string };
      const { error: updErr } = await supabase
        .from('calibration_measurements')
        .update(fields)
        .eq('id', id)
        .eq('work_order_id', workOrderId);
      throwIfError(updErr);
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase.from('calibration_measurements').insert(toInsert);
      throwIfError(insErr);
    }

    const { data: allM, error: fetchErr } = await supabase
      .from('calibration_measurements')
      .select('*, reference_standard:reference_standards(name, asset_tag)')
      .eq('work_order_id', workOrderId)
      .order('point_index', { ascending: true })
      .order('recorded_at', { ascending: true });
    throwIfError(fetchErr);

    const asFoundStatus = summarizeAcceptance((allM || []).map((r) => r.pass_fail_as_found));
    const asLeftStatus = summarizeAcceptance((allM || []).map((r) => r.pass_fail_as_left));
    const { error: rollupErr } = await supabase
      .from('work_orders')
      .update({ as_found_status: asFoundStatus, as_left_status: asLeftStatus })
      .eq('id', workOrderId);
    throwIfError(rollupErr);

    if ((allM || []).length > 0) {
      await supabase
        .from('work_orders')
        .update({ status: 'in_progress' })
        .eq('id', workOrderId)
        .in('status', ['draft', 'scheduled']);
    }

    await logAuditDirect('measurements.batch_saved', 'work_orders', workOrderId, {
      point_count: prepared.length,
      as_found_status: asFoundStatus,
      as_left_status: asLeftStatus,
    });

    return { measurements: allM || [], asFoundStatus, asLeftStatus };
  }
  m = /^\/api\/work-orders\/([^/]+)\/reference-standards$/.exec(pathname);
  if (m && method === 'POST') {
    const workOrderId = decodeURIComponent(m[1]);
    const stdId = String(payload.reference_standard_id || '');
    const { data: std, error: sErr } = await supabase
      .from('reference_standards')
      .select('*')
      .eq('id', stdId)
      .single();
    throwIfError(sErr);
    const { data, error } = await supabase
      .from('work_order_reference_standards')
      .upsert({
        work_order_id: workOrderId,
        reference_standard_id: stdId,
        certificate_number_snapshot: std?.certificate_number || null,
        due_date_snapshot: std?.next_due_date || null,
        traceability_snapshot: std?.traceability_source || null,
      })
      .select('*, reference_standard:reference_standards(*)')
      .single();
    throwIfError(error);
    return { link: data };
  }
  m = /^\/api\/work-orders\/([^/]+)\/reference-standards\/([^/]+)$/.exec(pathname);
  if (m && method === 'DELETE') {
    const { error } = await supabase
      .from('work_order_reference_standards')
      .delete()
      .eq('work_order_id', decodeURIComponent(m[1]))
      .eq('reference_standard_id', decodeURIComponent(m[2]));
    throwIfError(error);
    return { deleted: true };
  }
  m = /^\/api\/work-orders\/([^/]+)\/uncertainty$/.exec(pathname);
  if (m && method === 'POST') {
    const workOrderId = decodeURIComponent(m[1]);
    const calc = calculateUncertaintyBudget([
      {
        source_name: String(payload.source_name || ''),
        uncertainty_type: (payload.uncertainty_type as 'A' | 'B') || 'B',
        distribution: (payload.distribution as UncertaintyDistribution) || 'rectangular',
        half_width_value: Number(payload.half_width_value || 0),
        divisor: payload.divisor !== null && payload.divisor !== undefined ? Number(payload.divisor) : null,
        sensitivity_coeff: payload.sensitivity_coeff !== null && payload.sensitivity_coeff !== undefined ? Number(payload.sensitivity_coeff) : 1,
        degrees_of_freedom: payload.degrees_of_freedom !== null && payload.degrees_of_freedom !== undefined ? Number(payload.degrees_of_freedom) : null,
      },
    ]);
    const row = calc.contributors[0];
    const { data, error } = await supabase
      .from('calibration_uncertainty_budgets')
      .insert({
        work_order_id: workOrderId,
        source_name: row.source_name,
        uncertainty_type: row.uncertainty_type,
        distribution: row.distribution,
        half_width_value: row.half_width_value,
        divisor: row.divisor,
        sensitivity_coeff: row.sensitivity_coeff,
        degrees_of_freedom: row.degrees_of_freedom,
        unit: String(payload.unit || ''),
        standard_uncertainty: row.standard_uncertainty,
        contribution_sq: row.contribution_sq,
        notes: payload.notes ? String(payload.notes) : null,
      })
      .select()
      .single();
    throwIfError(error);
    return { contributor: data };
  }
  m = /^\/api\/uncertainty\/([^/]+)$/.exec(pathname);
  if (m && method === 'DELETE') {
    const { error } = await supabase
      .from('calibration_uncertainty_budgets')
      .delete()
      .eq('id', decodeURIComponent(m[1]));
    throwIfError(error);
    return { deleted: true };
  }
  m = /^\/api\/measurements\/([^/]+)$/.exec(pathname);
  if (m && method === 'DELETE') {
    const { error } = await supabase
      .from('calibration_measurements')
      .delete()
      .eq('id', decodeURIComponent(m[1]));
    throwIfError(error);
    return { deleted: true };
  }
  m = /^\/api\/work-orders\/([^/]+)\/submit-qa$/.exec(pathname);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const { data, error } = await supabase
      .from('work_orders')
      .update({ status: 'pending_qa' })
      .eq('id', id)
      .in('status', ['draft', 'scheduled', 'in_progress'])
      .select('id, status')
      .single();
    if (error || !data) {
      throwIfError(error || { message: 'Work order cannot be submitted for QA from its current status.', code: 'INVALID_STATUS' });
    }
    await logAuditDirect('work_order.submitted_for_qa', 'work_orders', id);
    return { workOrder: data };
  }
  m = /^\/api\/work-orders\/([^/]+)\/qa-review$/.exec(pathname);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const uid = await getCurrentUserId();
    const decision = payload.decision === 'approved' ? 'approved' : 'rejected';
    const { data: review, error } = await supabase
      .from('qa_reviews')
      .insert({
        work_order_id: id,
        reviewer_id: uid,
        decision,
        comments: payload.comments || null,
      })
      .select()
      .single();
    throwIfError(error);
    const nextStatus = decision === 'approved' ? 'completed' : 'in_progress';
    const { error: woErr } = await supabase
      .from('work_orders')
      .update({
        status: nextStatus,
        qa_reviewer_id: uid,
        completed_at: decision === 'approved' ? new Date().toISOString() : null,
      })
      .eq('id', id);
    throwIfError(woErr);
    const isIndependent = review?.is_independent !== false;
    await logAuditDirect(
      isIndependent ? `qa_review.${decision}` : `qa_review.${decision}.self_review_flagged`,
      'work_orders',
      id,
      { decision, is_independent: isIndependent }
    );
    return { review, status: nextStatus, isIndependent, selfReviewWarning: !isIndependent };
  }
  m = /^\/api\/work-orders\/([^/]+)$/.exec(pathname);
  if (m && method === 'PATCH') {
    const id = decodeURIComponent(m[1]);
    const { data, error } = await supabase.from('work_orders').update(payload).eq('id', id).select().single();
    throwIfError(error);
    return { workOrder: data };
  }
  if (m && method === 'DELETE') {
    const id = decodeURIComponent(m[1]);
    const { error } = await supabase.from('work_orders').delete().eq('id', id);
    throwIfError(error);
    return { deleted: true, id };
  }

  // ---- OOT Events ----
  if (pathname === '/api/oot-events' && method === 'GET') {
    const { data, error } = await supabase
      .from('oot_events')
      .select(
        '*, instrument:instruments(name, asset_tag), work_order:work_orders(reference_code), assignee:profiles!oot_events_assigned_to_fkey(full_name)'
      )
      .order('created_at', { ascending: false });
    throwIfError(error);
    return { ootEvents: data || [] };
  }
  if (pathname === '/api/oot-events' && method === 'POST') {
    const uid = await getCurrentUserId();
    const { data, error } = await supabase
      .from('oot_events')
      .insert({ ...payload, reported_by: uid })
      .select(
        '*, instrument:instruments(name, asset_tag), work_order:work_orders(reference_code), assignee:profiles!oot_events_assigned_to_fkey(full_name)'
      )
      .single();
    throwIfError(error);
    return { ootEvent: data };
  }
  m = /^\/api\/oot-events\/([^/]+)$/.exec(pathname);
  if (m && method === 'PATCH') {
    const id = decodeURIComponent(m[1]);
    const { data, error } = await supabase
      .from('oot_events')
      .update(payload)
      .eq('id', id)
      .select(
        '*, instrument:instruments(name, asset_tag), work_order:work_orders(reference_code), assignee:profiles!oot_events_assigned_to_fkey(full_name)'
      )
      .single();
    throwIfError(error);
    return { ootEvent: data };
  }
  if (m && method === 'DELETE') {
    const id = decodeURIComponent(m[1]);
    const { error } = await supabase.from('oot_events').delete().eq('id', id);
    throwIfError(error);
    return { deleted: true, id };
  }

  // ---- Certificates ----
  if (pathname === '/api/certificates' && method === 'GET') {
    let { data, error } = await supabase
      .from('certificates')
      .select(
        '*, customer:customers(name), instrument:instruments(name, asset_tag, serial_number, last_calibration_date, next_due_date), work_order:work_orders(reference_code), generated_by_profile:profiles!certificates_generated_by_fkey(full_name), qa_approved_profile:profiles!certificates_qa_approved_by_fkey(full_name)'
      )
      .order('created_at', { ascending: false });
    if (error && (error.code === '42703' || error.code === 'PGRST200')) {
      const fb = await supabase
        .from('certificates')
        .select(
          '*, customer:customers(name), instrument:instruments(name, asset_tag, serial_number, last_calibration_date, next_due_date), work_order:work_orders(reference_code)'
        )
        .order('created_at', { ascending: false });
      data = fb.data;
      error = fb.error;
    }
    throwIfError(error);
    return { certificates: data || [] };
  }
  m = /^\/api\/certificates\/([^/]+)\/revoke$/.exec(pathname);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const { data, error } = await supabase
      .from('certificates')
      .update({
        status: 'revoked',
        revoked_at: new Date().toISOString(),
        revocation_reason: String(payload.reason || 'Revoked'),
      })
      .eq('id', id)
      .select()
      .single();
    throwIfError(error);
    return { certificate: data };
  }

  // ---- Audit Logs ----
  if (pathname === '/api/audit-logs' && method === 'GET') {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, actor_id, action, entity_type, entity_id, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    throwIfError(error);
    return { auditLogs: data || [] };
  }

  // ---- Reports Analytics ----
  if (pathname === '/api/reports/analytics' && method === 'GET') {
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const in60 = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const in90 = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);

    const [instRes, woRes, certRes, ootRes, stdRes] = await Promise.all([
      supabase.from('instruments').select('status, next_due_date'),
      supabase.from('work_orders').select('status, as_found_status, as_left_status'),
      supabase.from('certificates').select('status'),
      supabase.from('oot_events').select('status'),
      supabase.from('reference_standards').select('status, next_due_date'),
    ]);
    throwIfError(instRes.error || woRes.error || certRes.error || ootRes.error || stdRes.error);

    const instruments = instRes.data || [];
    const workOrders = woRes.data || [];
    const certificates = certRes.data || [];
    const ootEvents = ootRes.data || [];
    const standards = stdRes.data || [];

    const activeInst = instruments.filter((i) => i.status !== 'retired');
    const overdueCount = activeInst.filter((i) => i.next_due_date && i.next_due_date < today).length;
    const due30 = activeInst.filter((i) => i.next_due_date && i.next_due_date >= today && i.next_due_date <= in30).length;
    const due60 = activeInst.filter((i) => i.next_due_date && i.next_due_date > in30 && i.next_due_date <= in60).length;
    const due90 = activeInst.filter((i) => i.next_due_date && i.next_due_date > in60 && i.next_due_date <= in90).length;

    const statusCounts = new Map<string, number>();
    for (const w of workOrders) {
      statusCounts.set(w.status, (statusCounts.get(w.status) || 0) + 1);
    }

    return {
      kpis: {
        totalInstruments: instruments.length,
        activeInstruments: activeInst.length,
        overdueInstruments: overdueCount,
        totalWorkOrders: workOrders.length,
        completedWorkOrders: workOrders.filter((w) => w.status === 'completed').length,
        issuedCertificates: certificates.filter((c) => c.status === 'issued').length,
        revokedCertificates: certificates.filter((c) => c.status === 'revoked').length,
        openOotEvents: ootEvents.filter((o) => o.status !== 'closed').length,
        overdueStandards: standards.filter((s) => s.status !== 'retired' && s.next_due_date && s.next_due_date < today).length,
      },
      recallForecast: [
        { bucket: 'Overdue', count: overdueCount },
        { bucket: '0–30 days', count: due30 },
        { bucket: '31–60 days', count: due60 },
        { bucket: '61–90 days', count: due90 },
      ],
      workOrderBreakdown: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
    };
  }

  return undefined;
}
