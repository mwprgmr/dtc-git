import crypto from 'crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { getServerSupabaseConfig, createServiceRoleClient } from '../supabase.ts';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { recordAuditLog } from '../utils/audit.ts';
import { generateCertificatePdf, type CertificatePdfLayout } from '../utils/pdfCertificate.ts';
import { calculateNextDueDate, calculateUncertaintyBudget } from '../../src/lib/metrology.ts';

export const operationsRouter = Router();

const uuidParam = z.string().uuid();

// ----------------------------------------------------------------------------
// 1. LIVE SUPABASE CONNECTION & SCHEMA READINESS CHECK
// ----------------------------------------------------------------------------
operationsRouter.get('/health/supabase', async (_req: Request, res: Response) => {
  const config = getServerSupabaseConfig();
  if (!config.isConfigured) {
    res.json({
      envConfigured: false,
      reachable: false,
      schemaReady: false,
      message: 'Supabase URL or anon key is not configured in server environment variables.',
    });
    return;
  }

  try {
    const anonClient = createClient(config.url, config.anonKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    const [profilesCheck, workOrdersCheck] = await Promise.all([
      anonClient.from('profiles').select('id').limit(1),
      anonClient.from('work_orders').select('id').limit(1),
    ]);
    const error = profilesCheck.error || workOrdersCheck.error;

    if (error) {
      const schemaMissing =
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        error.message.toLowerCase().includes('does not exist') ||
        error.message.toLowerCase().includes('could not find the table');
      res.json({
        envConfigured: true,
        reachable: !error.message.toLowerCase().includes('fetch failed'),
        schemaReady: false,
        message: schemaMissing
          ? `Connected to Supabase, but database migrations have not been applied yet (${error.message}).`
          : `Supabase responded with: ${error.message}`,
      });
      return;
    }

    res.json({
      envConfigured: true,
      reachable: true,
      schemaReady: true,
      message: 'Supabase connection verified and schema tables are reachable.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error reaching Supabase.';
    res.json({
      envConfigured: true,
      reachable: false,
      schemaReady: false,
      message,
    });
  }
});

// ----------------------------------------------------------------------------
// 2. CUSTOMERS CRUD
// ----------------------------------------------------------------------------
const customerCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  contact_person: z.string().trim().max(120).optional().nullable(),
  email: z.string().trim().email().max(160).optional().nullable().or(z.literal('')),
  phone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(240).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  country: z.string().trim().min(2).max(80).default('Saudi Arabia'),
});

operationsRouter.get(
  '/customers',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const { data, error } = await req.supabaseClient!
      .from('customers')
      .select('id, name, contact_person, email, phone, address, city, country, is_active, created_at')
      .order('name', { ascending: true });

    if (error) {
      res.status(500).json({ error: 'Failed to load customers.' });
      return;
    }
    res.json({ customers: data || [] });
  }
);

operationsRouter.post(
  '/customers',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = customerCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid customer data.', details: parsed.error.flatten() });
      return;
    }

    const payload = {
      ...parsed.data,
      email: parsed.data.email || null,
      created_by: req.userProfile!.id,
    };

    const { data, error } = await req.supabaseClient!
      .from('customers')
      .insert(payload)
      .select()
      .single();

    if (error) {
      res.status(500).json({ error: 'Failed to create customer record.' });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'customer.created',
      entityType: 'customers',
      entityId: data.id,
      metadata: { name: data.name },
    });

    res.status(201).json({ customer: data });
  }
);

operationsRouter.patch(
  '/customers/:id',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = customerCreateSchema.partial().extend({ is_active: z.boolean().optional() }).safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid customer update request.' });
      return;
    }

    const updateData = { ...parsed.data };
    if (updateData.email === '') updateData.email = null;

    const { data, error } = await req.supabaseClient!
      .from('customers')
      .update(updateData)
      .eq('id', idCheck.data)
      .select()
      .single();

    if (error || !data) {
      res.status(404).json({ error: 'Customer not found or update failed.' });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'customer.updated',
      entityType: 'customers',
      entityId: data.id,
      metadata: { fields: Object.keys(updateData) },
    });

    res.json({ customer: data });
  }
);

operationsRouter.delete(
  '/customers/:id',
  requireAuth,
  requireRole(['Admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid customer identifier.' });
      return;
    }

    const client = req.supabaseClient!;
    const [instCount, woCount] = await Promise.all([
      client.from('instruments').select('id', { count: 'exact' }).eq('customer_id', idCheck.data).limit(0),
      client.from('work_orders').select('id', { count: 'exact' }).eq('customer_id', idCheck.data).limit(0),
    ]);

    if (instCount.error || woCount.error) {
      res.status(500).json({ error: (instCount.error || woCount.error)?.message || 'Failed to check linked records.' });
      return;
    }

    if ((instCount.count ?? 0) > 0 || (woCount.count ?? 0) > 0) {
      res.status(409).json({
        error: 'Cannot delete customer with linked instruments or work orders. Deactivate the customer instead.',
        code: 'HAS_LINKED_RECORDS',
      });
      return;
    }

    const { data, error } = await client
      .from('customers')
      .delete()
      .eq('id', idCheck.data)
      .select('id, name')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({
        error: error?.message || 'Customer not found.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'customer.deleted',
      entityType: 'customers',
      entityId: data.id,
      metadata: { name: data.name },
    });

    res.json({ deleted: true, id: data.id });
  }
);

// ----------------------------------------------------------------------------
// 3. INSTRUMENTS CRUD
// ----------------------------------------------------------------------------
const instrumentSchema = z.object({
  customer_id: z.string().uuid(),
  asset_tag: z.string().trim().max(80).optional().nullable(),
  name: z.string().trim().min(2).max(160),
  manufacturer: z.string().trim().max(120).optional().nullable(),
  model: z.string().trim().max(120).optional().nullable(),
  serial_number: z.string().trim().max(120).optional().nullable(),
  category: z.string().trim().max(80).optional().nullable(),
  measurement_range: z.string().trim().max(120).optional().nullable(),
  accuracy_class: z.string().trim().max(120).optional().nullable(),
  resolution: z.string().trim().max(80).optional().nullable(),
  unit_of_measure: z.string().trim().max(40).optional().nullable(),
  procedure_reference: z.string().trim().max(120).optional().nullable(),
  department: z.string().trim().max(80).optional().nullable(),
  recall_status: z.string().trim().max(40).optional().nullable(),
  location: z.string().trim().max(120).optional().nullable(),
  calibration_interval_months: z.coerce.number().int().min(1).max(120).optional().nullable(),
  last_calibration_date: z.string().date().optional().nullable().or(z.literal('')),
  next_due_date: z.string().date().optional().nullable().or(z.literal('')),
  status: z.enum(['active', 'in_calibration', 'out_of_service', 'retired']).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

operationsRouter.get('/instruments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { data, error } = await req.supabaseClient!
    .from('instruments')
    .select('*, customer:customers(name)')
    .order('created_at', { ascending: false });

  if (error) {
    res.status(500).json({ error: error.message || 'Failed to load instruments.', code: error.code });
    return;
  }
  res.json({ instruments: data || [] });
});

operationsRouter.post(
  '/instruments',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = instrumentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid instrument data.', details: parsed.error.flatten() });
      return;
    }

    const lastCal = parsed.data.last_calibration_date || null;
    const computedDue =
      parsed.data.next_due_date ||
      calculateNextDueDate(lastCal, parsed.data.calibration_interval_months) ||
      null;

    const payload = {
      ...parsed.data,
      last_calibration_date: lastCal,
      next_due_date: computedDue,
      created_by: req.userProfile!.id,
    };

    const { data, error } = await req.supabaseClient!
      .from('instruments')
      .insert(payload)
      .select('*, customer:customers(name)')
      .single();

    if (error) {
      res.status(500).json({ error: 'Failed to create instrument record.' });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'instrument.created',
      entityType: 'instruments',
      entityId: data.id,
      metadata: { name: data.name, asset_tag: data.asset_tag, customer_id: data.customer_id },
    });

    res.status(201).json({ instrument: data });
  }
);

operationsRouter.patch(
  '/instruments/:id',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = instrumentSchema.partial().safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid instrument update request.' });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (updateData.last_calibration_date === '') updateData.last_calibration_date = null;
    if (updateData.next_due_date === '') updateData.next_due_date = null;

    const { data, error } = await req.supabaseClient!
      .from('instruments')
      .update(updateData)
      .eq('id', idCheck.data)
      .select('*, customer:customers(name)')
      .single();

    if (error || !data) {
      res.status(404).json({ error: 'Instrument not found or update failed.' });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'instrument.updated',
      entityType: 'instruments',
      entityId: data.id,
      metadata: { fields: Object.keys(updateData) },
    });

    res.json({ instrument: data });
  }
);

operationsRouter.delete(
  '/instruments/:id',
  requireAuth,
  requireRole(['Admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid instrument identifier.' });
      return;
    }

    const client = req.supabaseClient!;
    const [woCount, certCount] = await Promise.all([
      client.from('work_orders').select('id', { count: 'exact' }).eq('instrument_id', idCheck.data).limit(0),
      client.from('certificates').select('id', { count: 'exact' }).eq('instrument_id', idCheck.data).limit(0),
    ]);

    if (woCount.error || certCount.error) {
      res.status(500).json({ error: (woCount.error || certCount.error)?.message || 'Failed to check linked records.' });
      return;
    }

    if ((woCount.count ?? 0) > 0 || (certCount.count ?? 0) > 0) {
      res.status(409).json({
        error: 'Cannot delete instrument with linked work orders or certificates. Set status to retired instead.',
        code: 'HAS_LINKED_RECORDS',
      });
      return;
    }

    const { data, error } = await client
      .from('instruments')
      .delete()
      .eq('id', idCheck.data)
      .select('id, name, asset_tag')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({
        error: error?.message || 'Instrument not found.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'instrument.deleted',
      entityType: 'instruments',
      entityId: data.id,
      metadata: { name: data.name, asset_tag: data.asset_tag },
    });

    res.json({ deleted: true, id: data.id });
  }
);

// ----------------------------------------------------------------------------
// 4. REFERENCE STANDARDS CRUD
// ----------------------------------------------------------------------------
const standardSchema = z.object({
  asset_tag: z.string().trim().max(80).optional().nullable(),
  name: z.string().trim().min(2).max(160),
  manufacturer: z.string().trim().max(120).optional().nullable(),
  model: z.string().trim().max(120).optional().nullable(),
  serial_number: z.string().trim().max(120).optional().nullable(),
  category: z.string().trim().max(80).optional().nullable(),
  certificate_number: z.string().trim().max(100).optional().nullable(),
  traceability_source: z.string().trim().max(160).optional().nullable(),
  calibration_date: z.string().date().optional().nullable().or(z.literal('')),
  measurement_range: z.string().trim().max(120).optional().nullable(),
  accuracy_spec: z.string().trim().max(160).optional().nullable(),
  uncertainty_statement: z.string().trim().max(400).optional().nullable(),
  next_due_date: z.string().date().optional().nullable().or(z.literal('')),
  status: z.enum(['active', 'in_calibration', 'out_of_service', 'retired']).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

operationsRouter.get(
  '/reference-standards',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const { data, error } = await req.supabaseClient!
      .from('reference_standards')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: 'Failed to load reference standards.' });
      return;
    }
    res.json({ referenceStandards: data || [] });
  }
);

operationsRouter.post(
  '/reference-standards',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = standardSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reference standard data.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('reference_standards')
      .insert({
        ...parsed.data,
        calibration_date: parsed.data.calibration_date || null,
        next_due_date: parsed.data.next_due_date || null,
        created_by: req.userProfile!.id,
      })
      .select()
      .single();

    if (error) {
      res.status(500).json({ error: 'Failed to create reference standard.' });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'reference_standard.created',
      entityType: 'reference_standards',
      entityId: data.id,
      metadata: { name: data.name, asset_tag: data.asset_tag },
    });

    res.status(201).json({ referenceStandard: data });
  }
);

operationsRouter.patch(
  '/reference-standards/:id',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = standardSchema.partial().safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid reference standard update payload.' });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (updateData.calibration_date === '') updateData.calibration_date = null;
    if (updateData.next_due_date === '') updateData.next_due_date = null;

    const { data, error } = await req.supabaseClient!
      .from('reference_standards')
      .update(updateData)
      .eq('id', idCheck.data)
      .select()
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({
        error: error?.message || 'Reference standard not found.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'reference_standard.updated',
      entityType: 'reference_standards',
      entityId: data.id,
      metadata: { fields: Object.keys(updateData) },
    });

    res.json({ referenceStandard: data });
  }
);

operationsRouter.delete(
  '/reference-standards/:id',
  requireAuth,
  requireRole(['Admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid reference standard identifier.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('reference_standards')
      .delete()
      .eq('id', idCheck.data)
      .select('id, name, asset_tag')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({
        error: error?.message || 'Reference standard not found.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'reference_standard.deleted',
      entityType: 'reference_standards',
      entityId: data.id,
      metadata: { name: data.name, asset_tag: data.asset_tag },
    });

    res.json({ deleted: true, id: data.id });
  }
);

// ----------------------------------------------------------------------------
// 5. WORK ORDERS CRUD + INTEGRITY CHECKS + MEASUREMENTS + QA WORKFLOW
// ----------------------------------------------------------------------------
const workOrderCreateSchema = z.object({
  reference_code: z.string().trim().max(80).optional().nullable(),
  customer_id: z.string().uuid(),
  instrument_id: z.string().uuid(),
  assigned_technician_id: z.string().uuid().optional().nullable().or(z.literal('')),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  scheduled_date: z.string().date().optional().nullable().or(z.literal('')),
  due_date: z.string().date().optional().nullable().or(z.literal('')),
  received_at: z.string().optional().nullable().or(z.literal('')),
  received_condition: z.string().trim().max(400).optional().nullable(),
  procedure_reference: z.string().trim().max(160).optional().nullable(),
  scope_notes: z.string().trim().max(1000).optional().nullable(),
});

operationsRouter.get('/work-orders', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { data, error } = await req.supabaseClient!
    .from('work_orders')
    .select(
      `
      id,
      reference_code,
      customer_id,
      instrument_id,
      assigned_technician_id,
      status,
      priority,
      scheduled_date,
      due_date,
      completed_at,
      scope_notes,
      created_at,
      customer:customers(name),
      instrument:instruments(name, asset_tag, serial_number),
      assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)
    `
    )
    .order('created_at', { ascending: false });

  if (error) {
    res.status(500).json({ error: 'Failed to load work orders.' });
    return;
  }
  res.json({ workOrders: data || [] });
});

operationsRouter.post(
  '/work-orders',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = workOrderCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid work order payload.', details: parsed.error.flatten() });
      return;
    }

    // Verify instrument belongs to selected customer before inserting
    const { data: inst, error: instErr } = await req.supabaseClient!
      .from('instruments')
      .select('id, customer_id')
      .eq('id', parsed.data.instrument_id)
      .single();

    if (instErr || !inst) {
      res.status(404).json({ error: 'Referenced instrument not found.' });
      return;
    }
    if (inst.customer_id !== parsed.data.customer_id) {
      res.status(400).json({ error: 'Selected instrument does not belong to the chosen customer.' });
      return;
    }

    const status = parsed.data.scheduled_date ? 'scheduled' : 'draft';
    const { data, error } = await req.supabaseClient!
      .from('work_orders')
      .insert({
        reference_code: parsed.data.reference_code || null,
        customer_id: parsed.data.customer_id,
        instrument_id: parsed.data.instrument_id,
        assigned_technician_id: parsed.data.assigned_technician_id || null,
        priority: parsed.data.priority,
        status,
        scheduled_date: parsed.data.scheduled_date || null,
        due_date: parsed.data.due_date || null,
        received_at: parsed.data.received_at || null,
        received_condition: parsed.data.received_condition || null,
        procedure_reference: parsed.data.procedure_reference || null,
        received_by: parsed.data.received_at ? req.userProfile!.id : null,
        scope_notes: parsed.data.scope_notes || null,
        created_by: req.userProfile!.id,
      })
      .select()
      .single();

    if (error) {
      res.status(500).json({ error: 'Failed to create work order.' });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'work_order.created',
      entityType: 'work_orders',
      entityId: data.id,
      metadata: {
        reference_code: data.reference_code,
        customer_id: data.customer_id,
        instrument_id: data.instrument_id,
      },
    });

    res.status(201).json({ workOrder: data });
  }
);

const workOrderUpdateSchema = z.object({
  reference_code: z.string().trim().max(80).optional().nullable(),
  assigned_technician_id: z.string().uuid().optional().nullable().or(z.literal('')),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
  status: z.enum(['draft', 'scheduled', 'in_progress', 'pending_qa', 'cancelled']).optional(),
  scheduled_date: z.string().date().optional().nullable().or(z.literal('')),
  due_date: z.string().date().optional().nullable().or(z.literal('')),
  scope_notes: z.string().trim().max(1000).optional().nullable(),
});

operationsRouter.patch(
  '/work-orders/:id',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = workOrderUpdateSchema.safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid work order update request.' });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (updateData.assigned_technician_id === '') updateData.assigned_technician_id = null;
    if (updateData.scheduled_date === '') updateData.scheduled_date = null;
    if (updateData.due_date === '') updateData.due_date = null;

    const client = req.supabaseClient!;
    const { data, error } = await client
      .from('work_orders')
      .update(updateData)
      .eq('id', idCheck.data)
      .select(
        '*, customer:customers(name), instrument:instruments(name, asset_tag), assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)'
      )
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({
        error: error?.message || 'Work order not found or update failed.',
        code: error?.code,
      });
      return;
    }

    const action =
      parsed.data.status === 'cancelled'
        ? 'work_order.cancelled'
        : parsed.data.assigned_technician_id !== undefined
          ? 'work_order.assigned'
          : 'work_order.updated';

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action,
      entityType: 'work_orders',
      entityId: data.id,
      metadata: { fields: Object.keys(updateData), status: data.status, assigned_technician_id: data.assigned_technician_id },
    });

    res.json({ workOrder: data });
  }
);

operationsRouter.delete(
  '/work-orders/:id',
  requireAuth,
  requireRole(['Admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid work order identifier.' });
      return;
    }

    const client = req.supabaseClient!;
    const [certCheck, qaCheck] = await Promise.all([
      client.from('certificates').select('id', { count: 'exact' }).eq('work_order_id', idCheck.data).limit(0),
      client.from('qa_reviews').select('id', { count: 'exact' }).eq('work_order_id', idCheck.data).limit(0),
    ]);

    if (certCheck.error || qaCheck.error) {
      res.status(500).json({ error: (certCheck.error || qaCheck.error)?.message || 'Failed to check protected records.' });
      return;
    }

    if ((certCheck.count ?? 0) > 0 || (qaCheck.count ?? 0) > 0) {
      res.status(409).json({
        error: 'Cannot delete a work order that has QA review records or certificates. Cancel it instead to preserve traceability.',
        code: 'HAS_PROTECTED_RECORDS',
      });
      return;
    }

    const { data, error } = await client
      .from('work_orders')
      .delete()
      .eq('id', idCheck.data)
      .select('id, reference_code')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({
        error: error?.message || 'Work order not found.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'work_order.deleted',
      entityType: 'work_orders',
      entityId: data.id,
      metadata: { reference_code: data.reference_code },
    });

    res.json({ deleted: true, id: data.id });
  }
);

operationsRouter.get(
  '/work-orders/:id/details',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid work order id.' });
      return;
    }

    const client = req.supabaseClient!;
    const [woRes, measRes, qaRes, certRes] = await Promise.all([
      client
        .from('work_orders')
        .select(
          `
          id, reference_code, customer_id, instrument_id, assigned_technician_id,
          status, priority, scheduled_date, due_date, completed_at, scope_notes, created_at,
          customer:customers(name),
          instrument:instruments(name, asset_tag, serial_number, manufacturer, model),
          assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)
        `
        )
        .eq('id', idCheck.data)
        .single(),
      client
        .from('calibration_measurements')
        .select('*, reference_standard:reference_standards(name, asset_tag)')
        .eq('work_order_id', idCheck.data)
        .order('recorded_at', { ascending: true }),
      client
        .from('qa_reviews')
        .select('*, reviewer:profiles(full_name, email)')
        .eq('work_order_id', idCheck.data)
        .order('reviewed_at', { ascending: false }),
      client
        .from('certificates')
        .select('id, document_reference, revision_number, calibration_date, due_date, status, verification_code_hint, issued_at, revoked_at, storage_path')
        .eq('work_order_id', idCheck.data)
        .order('created_at', { ascending: false }),
    ]);

    if (woRes.error || !woRes.data) {
      res.status(404).json({ error: 'Work order not found.' });
      return;
    }

    res.json({
      workOrder: woRes.data,
      measurements: measRes.data || [],
      qaReviews: qaRes.data || [],
      certificates: certRes.data || [],
    });
  }
);

const measurementCreateSchema = z.object({
  parameter_name: z.string().trim().min(1).max(120),
  unit: z.string().trim().max(40).default(''),
  nominal_value: z.string().trim().max(60).optional().nullable(),
  reference_value: z.string().trim().max(60).optional().nullable(),
  indicated_value: z.string().trim().max(60).optional().nullable(),
  reference_standard_id: z.string().uuid().optional().nullable().or(z.literal('')),
  notes: z.string().trim().max(500).optional().nullable(),
});

operationsRouter.post(
  '/work-orders/:id/measurements',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = measurementCreateSchema.safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid measurement observation data.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('calibration_measurements')
      .insert({
        work_order_id: idCheck.data,
        parameter_name: parsed.data.parameter_name,
        unit: parsed.data.unit,
        nominal_value: parsed.data.nominal_value || null,
        reference_value: parsed.data.reference_value || null,
        indicated_value: parsed.data.indicated_value || null,
        reference_standard_id: parsed.data.reference_standard_id || null,
        notes: parsed.data.notes || null,
        recorded_by: req.userProfile!.id,
      })
      .select('*, reference_standard:reference_standards(name, asset_tag)')
      .single();

    if (error) {
      const isAdminOrMgr =
        req.userProfile!.role === 'Admin' || req.userProfile!.role === 'Manager';
      res.status(isAdminOrMgr ? 500 : 403).json({
        error: isAdminOrMgr
          ? error.message || 'Failed to save measurement observation.'
          : 'Unable to save measurement. Confirm the work order is assigned to you and still in progress.',
        code: error.code,
      });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'measurement.recorded',
      entityType: 'calibration_measurements',
      entityId: data.id,
      metadata: { work_order_id: idCheck.data, parameter_name: data.parameter_name },
    });

    res.status(201).json({ measurement: data });
  }
);

operationsRouter.patch(
  '/measurements/:id',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = measurementCreateSchema.partial().safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid measurement update request.' });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (updateData.reference_standard_id === '') updateData.reference_standard_id = null;

    const { data, error } = await req.supabaseClient!
      .from('calibration_measurements')
      .update(updateData)
      .eq('id', idCheck.data)
      .select('*, reference_standard:reference_standards(name, asset_tag)')
      .single();

    if (error || !data) {
      res.status(error ? 403 : 404).json({
        error: error?.message || 'Measurement not found or update not permitted.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'measurement.updated',
      entityType: 'calibration_measurements',
      entityId: data.id,
      metadata: { work_order_id: data.work_order_id, fields: Object.keys(updateData) },
    });

    res.json({ measurement: data });
  }
);

operationsRouter.delete(
  '/measurements/:id',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid measurement identifier.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('calibration_measurements')
      .delete()
      .eq('id', idCheck.data)
      .select('id, work_order_id, parameter_name')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({
        error: error?.message || 'Measurement not found.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'measurement.deleted',
      entityType: 'calibration_measurements',
      entityId: data.id,
      metadata: { work_order_id: data.work_order_id, parameter_name: data.parameter_name },
    });

    res.json({ deleted: true, id: data.id });
  }
);

operationsRouter.post(
  '/work-orders/:id/submit-qa',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid work order id.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('work_orders')
      .update({ status: 'pending_qa' })
      .eq('id', idCheck.data)
      .in('status', ['draft', 'scheduled', 'in_progress'])
      .select('id, status')
      .single();

    if (error || !data) {
      res.status(400).json({ error: 'Work order cannot be submitted for QA from its current status.' });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'work_order.submitted_for_qa',
      entityType: 'work_orders',
      entityId: idCheck.data,
    });

    res.json({ workOrder: data });
  }
);

operationsRouter.post(
  '/work-orders/:id/qa-review',
  requireAuth,
  requireRole(['QA', 'Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = z
      .object({
        decision: z.enum(['approved', 'rejected']),
        comments: z.string().trim().max(1000).optional().nullable(),
      })
      .safeParse(req.body);

    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid QA review decision.' });
      return;
    }

    const client = req.supabaseClient!;

    // Detect self-review when the reviewer also recorded calibration measurements on this work order
    const { data: ownMeasurements } = await client
      .from('calibration_measurements')
      .select('id')
      .eq('work_order_id', idCheck.data)
      .eq('recorded_by', req.userProfile!.id)
      .limit(1);

    const isIndependent = !ownMeasurements || ownMeasurements.length === 0;
    if (!isIndependent && req.userProfile!.role !== 'Admin') {
      res.status(403).json({
        error: 'Self-review is not permitted. An independent QA reviewer must approve this work order.',
        code: 'SELF_REVIEW_BLOCKED',
      });
      return;
    }

    const { data: review, error: reviewErr } = await client
      .from('qa_reviews')
      .insert({
        work_order_id: idCheck.data,
        reviewer_id: req.userProfile!.id,
        decision: parsed.data.decision,
        comments: parsed.data.comments || null,
      })
      .select()
      .single();

    if (reviewErr) {
      res.status(500).json({
        error: reviewErr.message || 'Failed to save QA review record.',
        code: reviewErr.code,
      });
      return;
    }

    const nextStatus = parsed.data.decision === 'approved' ? 'completed' : 'in_progress';
    const updatePayload: Record<string, unknown> = {
      status: nextStatus,
      qa_reviewer_id: req.userProfile!.id,
    };
    if (nextStatus === 'completed') {
      updatePayload.completed_at = new Date().toISOString();
    }

    const { error: woErr } = await client
      .from('work_orders')
      .update(updatePayload)
      .eq('id', idCheck.data);

    if (woErr) {
      res.status(500).json({
        error: woErr.message || 'QA decision saved, but work order status update failed.',
        code: woErr.code,
      });
      return;
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: isIndependent
        ? `qa_review.${parsed.data.decision}`
        : `qa_review.${parsed.data.decision}.self_review_flagged`,
      entityType: 'work_orders',
      entityId: idCheck.data,
      metadata: {
        decision: parsed.data.decision,
        reviewer_role: req.userProfile!.role,
        is_independent: isIndependent,
      },
    });

    res.status(201).json({
      review,
      status: nextStatus,
      isIndependent,
      selfReviewWarning: !isIndependent,
    });
  }
);

// ----------------------------------------------------------------------------
// 6. CERTIFICATES (DTC-TC-006/F02 PDF + HASHED QR + SIGNED URL + REVISION CONTROL)
// ----------------------------------------------------------------------------
function buildRangeLabel(fn: Record<string, unknown> | undefined): string | null {
  if (!fn) return null;
  const min = fn.range_min;
  const max = fn.range_max;
  const unit = fn.unit ? ` ${String(fn.unit)}` : '';
  if (min !== null && min !== undefined && max !== null && max !== undefined) {
    return `${min} to ${max}${unit}`.trim();
  }
  if (max !== null && max !== undefined) {
    return `${max}${unit}`.trim();
  }
  return null;
}

function buildDtcPdfInput(params: {
  wo: Record<string, unknown>;
  settings: Record<string, unknown> | null;
  fnMap: Map<string, Record<string, unknown>>;
  measurements: Array<Record<string, unknown>>;
  stdLinks: Array<Record<string, unknown>>;
  uncertaintyRows: Array<Record<string, unknown>>;
  documentReference: string;
  revisionNumber: number;
  revisionReason?: string | null;
  calibrationDate: string;
  dueDate: string | null;
  issuedAt: string;
  qaApprovedAtIso?: string | null;
  qaReviewerName: string;
  signatoryName: string;
  signatoryTitle: string;
  decisionRuleText: string;
  verificationUrl: string;
  verificationCodeHint: string;
  layoutConfig: CertificatePdfLayout;
}) {
  const { wo, settings, fnMap, measurements, stdLinks, uncertaintyRows } = params;
  const customerObj = wo.customer as { name?: string; address?: string | null; city?: string | null; contact_person?: string | null } | null;
  const instObj = wo.instrument as Record<string, unknown> | null;
  const techObj = wo.assigned_technician as { full_name?: string } | null;

  const k = Number(wo.coverage_factor_k ?? settings?.default_coverage_factor ?? 2);
  const uncSummary = calculateUncertaintyBudget(
    uncertaintyRows.map((u) => ({
      source_name: String(u.source_name || ''),
      uncertainty_type: String(u.uncertainty_type || 'B') as 'A' | 'B',
      distribution: String(u.distribution || 'normal') as 'normal' | 'rectangular' | 'triangular' | 'u_shaped' | 'custom',
      half_width_value: Number(u.half_width_value),
      divisor: Number(u.divisor),
      sensitivity_coeff: Number(u.sensitivity_coeff),
      degrees_of_freedom: u.degrees_of_freedom !== null && u.degrees_of_freedom !== undefined ? Number(u.degrees_of_freedom) : null,
    })),
    k
  );

  const formCode = String(settings?.form_code || 'DTC-TC-006/F02');
  const formRevision = String(settings?.form_revision || '00');
  const formEffectiveDate = String(settings?.form_effective_date || '01 DEC 2024');

  const pdfInput = {
    documentReference: params.documentReference,
    revisionNumber: params.revisionNumber,
    revisionReason: params.revisionReason || null,
    formCode,
    formRevision,
    formEffectiveDate,
    workOrderReference: String(wo.reference_code || String(wo.id).slice(0, 8)),
    companyName: (settings?.company_name as string | null) || 'Dorar Tammam Contracting EST',
    labDivision: (settings?.lab_division as string | null) || 'Calibration Laboratory',
    labAddress: (settings?.address as string | null) || 'Riyadh, Saudi Arabia',
    labPhone: (settings?.phone as string | null) || null,
    labFax: (settings?.fax as string | null) || null,
    labEmail: (settings?.email as string | null) || null,
    labWebsite: (settings?.website as string | null) || null,
    labCrNumber: (settings?.cr_number as string | null) || null,
    labVatNumber: (settings?.vat_number as string | null) || null,
    labMainOfficeAddress: (settings?.main_office_address as string | null) || null,
    labContact: [settings?.phone, settings?.email].filter(Boolean).join(' | '),
    customerName: customerObj?.name || 'Customer',
    customerAddress: [customerObj?.address, customerObj?.city].filter(Boolean).join(', ') || null,
    customerContact: customerObj?.contact_person || null,
    instrumentName: String(instObj?.name || 'Instrument'),
    assetTag: String(instObj?.asset_tag || ''),
    serialNumber: String(instObj?.serial_number || ''),
    manufacturer: String(instObj?.manufacturer || ''),
    model: String(instObj?.model || ''),
    measurementRange: (instObj?.measurement_range as string | null) || null,
    accuracyClass: (instObj?.accuracy_class as string | null) || null,
    resolution: (instObj?.resolution as string | null) || null,
    location: (instObj?.location as string | null) || null,
    receivedCondition: (wo.received_condition as string | null) || null,
    calibrationIntervalMonths:
      instObj?.calibration_interval_months !== null && instObj?.calibration_interval_months !== undefined
        ? Number(instObj.calibration_interval_months)
        : null,
    procedureReference: (wo.procedure_reference as string | null) || (instObj?.procedure_reference as string | null) || null,
    calibrationDate: params.calibrationDate,
    dueDate: params.dueDate,
    issuedAtIso: params.issuedAt,
    qaApprovedAtIso: params.qaApprovedAtIso || params.issuedAt,
    technicianName: techObj?.full_name || null,
    qaReviewerName: params.qaReviewerName,
    authorizedSignatoryName: params.signatoryName,
    authorizedSignatoryTitle: params.signatoryTitle,
    decisionRuleText: params.decisionRuleText,
    environmental: {
      tempC: wo.environmental_temp_c !== null && wo.environmental_temp_c !== undefined ? Number(wo.environmental_temp_c) : null,
      rhPct: wo.environmental_rh_pct !== null && wo.environmental_rh_pct !== undefined ? Number(wo.environmental_rh_pct) : null,
      pressureHpa: wo.environmental_pressure_hpa !== null && wo.environmental_pressure_hpa !== undefined ? Number(wo.environmental_pressure_hpa) : null,
      notes: (wo.environmental_notes as string | null) || null,
    },
    asFoundSummary: (wo.as_found_status as string | null) || null,
    asLeftSummary: (wo.as_left_status as string | null) || null,
    adjustmentPerformed: Boolean(wo.adjustment_performed),
    adjustmentNotes: (wo.adjustment_notes as string | null) || null,
    referenceStandards: stdLinks.map((l) => {
      const s = l.reference_standard as Record<string, unknown> | null;
      return {
        name: String(s?.name || 'Reference Standard'),
        asset_tag: (s?.asset_tag as string | null) || null,
        serial_number: (s?.serial_number as string | null) || null,
        certificate_number: (l.certificate_number_snapshot || s?.certificate_number || null) as string | null,
        traceability_source: (l.traceability_snapshot || s?.traceability_source || null) as string | null,
        calibration_date: (s?.calibration_date as string | null) || null,
        next_due_date: (l.due_date_snapshot || s?.next_due_date || null) as string | null,
      };
    }),
    measurements: measurements.map((m) => {
      const fnObj = m.function_id ? fnMap.get(String(m.function_id)) : undefined;
      return {
        function_name: fnObj ? String(fnObj.name || 'General Measurements') : String(m.parameter_name || 'General Measurements'),
        range_label: buildRangeLabel(fnObj),
        parameter_name: String(m.parameter_name || ''),
        unit: String(m.unit || ''),
        direction: (m.direction as string | null) || null,
        nominal_value: (m.nominal_value as string | null) || null,
        reference_value: (m.reference_value as string | null) || null,
        indicated_value: (m.indicated_value as string | null) || null,
        as_found_indicated: (m.as_found_indicated as string | null) || null,
        as_left_indicated: (m.as_left_indicated as string | null) || null,
        error_as_found: m.error_as_found !== null && m.error_as_found !== undefined ? Number(m.error_as_found) : null,
        correction_as_found: m.correction_as_found !== null && m.correction_as_found !== undefined ? Number(m.correction_as_found) : null,
        error_as_left: m.error_as_left !== null && m.error_as_left !== undefined ? Number(m.error_as_left) : null,
        correction_as_left: m.correction_as_left !== null && m.correction_as_left !== undefined ? Number(m.correction_as_left) : null,
        lower_limit: m.lower_limit !== null && m.lower_limit !== undefined ? Number(m.lower_limit) : null,
        upper_limit: m.upper_limit !== null && m.upper_limit !== undefined ? Number(m.upper_limit) : null,
        pass_fail_as_found: (m.pass_fail_as_found as string | null) || null,
        pass_fail_as_left: (m.pass_fail_as_left as string | null) || null,
        expanded_uncertainty:
          m.expanded_uncertainty !== null && m.expanded_uncertainty !== undefined ? Number(m.expanded_uncertainty) : null,
        notes: (m.notes as string | null) || null,
      };
    }),
    uncertaintyBudget: uncSummary.contributors,
    combinedUncertainty: uncSummary.contributors.length > 0 ? uncSummary.combinedStandardUncertainty : null,
    expandedUncertainty: uncSummary.contributors.length > 0 ? uncSummary.expandedUncertainty : null,
    coverageFactorK: uncSummary.coverageFactorK,
    effectiveDof: uncSummary.effectiveDegreesOfFreedom,
    uncertaintyUnit: (uncertaintyRows[0]?.unit as string | undefined) || '',
    verificationUrl: params.verificationUrl,
    verificationCodeHint: params.verificationCodeHint,
    layout: {
      ...params.layoutConfig,
      decisionRule: params.layoutConfig.decisionRule || params.decisionRuleText,
      uncertaintyStatement:
        params.layoutConfig.uncertaintyStatement || (settings?.uncertainty_statement_template as string | undefined),
      certificationStatement:
        params.layoutConfig.certificationStatement || (settings?.certification_statement_template as string | undefined),
      stabilityStatement:
        params.layoutConfig.stabilityStatement || (settings?.stability_statement_template as string | undefined),
      disclaimer: params.layoutConfig.disclaimer || (settings?.certificate_disclaimer as string | undefined),
    },
  };

  return { pdfInput, uncSummary, formCode };
}

operationsRouter.get('/certificates', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const client = req.supabaseClient!;
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
  const customerFilter = typeof req.query.customerId === 'string' ? req.query.customerId.trim() : '';

  let query = client
    .from('certificates')
    .select(
      `
      id, work_order_id, instrument_id, customer_id, document_reference,
      previous_certificate_id, superseded_by_certificate_id, revision_number, revision_reason,
      form_code, decision_rule_text, public_verify_show_customer,
      calibration_date, due_date, authorized_signatory_name, authorized_signatory_title,
      layout_config, storage_bucket, storage_path, verification_code_hint, qr_enabled,
      status, generated_by, qa_approved_by, qa_approved_at, issued_at, revoked_at, revocation_reason, created_at,
      customer:customers(name),
      instrument:instruments(name, asset_tag, serial_number, last_calibration_date, next_due_date),
      work_order:work_orders(reference_code),
      generated_by_profile:profiles!certificates_generated_by_fkey(full_name),
      qa_approved_profile:profiles!certificates_qa_approved_by_fkey(full_name)
    `
    )
    .order('created_at', { ascending: false });

  if (statusFilter === 'issued' || statusFilter === 'revoked' || statusFilter === 'draft' || statusFilter === 'approved' || statusFilter === 'pending_qa') {
    query = query.eq('status', statusFilter);
  } else if (statusFilter === 'superseded') {
    query = query.not('superseded_by_certificate_id', 'is', null);
  }
  if (customerFilter && uuidParam.safeParse(customerFilter).success) {
    query = query.eq('customer_id', customerFilter);
  }

  let { data, error } = await query;

  // Fallback gracefully if migration 20261223000003 columns have not yet been applied
  if (error && (error.code === '42703' || error.code === 'PGRST200')) {
    const fallbackRes = await client
      .from('certificates')
      .select(
        `
        id, work_order_id, instrument_id, customer_id, document_reference,
        previous_certificate_id, revision_number, revision_reason,
        calibration_date, due_date, authorized_signatory_name, authorized_signatory_title,
        layout_config, storage_bucket, storage_path, verification_code_hint, qr_enabled,
        status, qa_approved_by, qa_approved_at, issued_at, revoked_at, revocation_reason, created_at,
        customer:customers(name),
        instrument:instruments(name, asset_tag, serial_number, last_calibration_date, next_due_date),
        work_order:work_orders(reference_code)
      `
      )
      .order('created_at', { ascending: false });
    data = (fallbackRes.data || []) as unknown as typeof data;
    error = fallbackRes.error;
  }

  if (error) {
    res.status(500).json({ error: error.message || 'Failed to load certificates.', code: error.code });
    return;
  }

  let rows = (data || []) as Array<Record<string, unknown>>;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  if (search) {
    rows = rows.filter((r) => {
      const cust = r.customer as { name?: string } | null;
      const inst = r.instrument as { name?: string; asset_tag?: string; serial_number?: string } | null;
      const wo = r.work_order as { reference_code?: string } | null;
      return [
        r.document_reference,
        cust?.name,
        inst?.name,
        inst?.asset_tag,
        inst?.serial_number,
        wo?.reference_code,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(search));
    });
  }

  const hasPaging = req.query.page !== undefined || req.query.pageSize !== undefined;
  if (hasPaging) {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 20));
    const total = rows.length;
    const start = (page - 1) * pageSize;
    res.json({ certificates: rows.slice(start, start + pageSize), total, page, pageSize });
    return;
  }

  res.json({ certificates: rows, total: rows.length });
});

operationsRouter.post(
  '/certificates/generate',
  requireAuth,
  requireRole(['QA', 'Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z
      .object({
        work_order_id: z.string().uuid(),
        document_reference: z.string().trim().min(2).max(80),
        calibration_date: z.string().date().optional().nullable().or(z.literal('')),
        due_date: z.string().date().optional().nullable().or(z.literal('')),
        authorized_signatory_name: z.string().trim().max(120).optional().nullable(),
        authorized_signatory_title: z.string().trim().max(120).optional().nullable(),
        decision_rule_text: z.string().trim().max(1200).optional().nullable(),
        public_verify_show_customer: z.boolean().optional(),
        layout_config: z.record(z.string(), z.unknown()).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Work order id and certificate number are required.' });
      return;
    }

    const client = req.supabaseClient!;
    const [woRes, qaRes, existingCertRes, settingsRes, fnRes, measRes, stdLinkRes, uncRes] = await Promise.all([
      client
        .from('work_orders')
        .select(
          `
          *,
          customer:customers(name, address, city, contact_person),
          instrument:instruments(*),
          assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)
        `
        )
        .eq('id', parsed.data.work_order_id)
        .single(),
      client
        .from('qa_reviews')
        .select('id, decision, reviewed_at, reviewer_id, reviewer:profiles(full_name, email)')
        .eq('work_order_id', parsed.data.work_order_id)
        .eq('decision', 'approved')
        .order('reviewed_at', { ascending: false })
        .limit(1),
      client
        .from('certificates')
        .select('id, document_reference, revision_number, status')
        .eq('work_order_id', parsed.data.work_order_id)
        .eq('revision_number', 1)
        .neq('status', 'revoked')
        .limit(1),
      client.from('lab_settings').select('*').eq('id', 1).maybeSingle(),
      client.from('calibration_functions').select('id, name, unit, range_min, range_max').eq('work_order_id', parsed.data.work_order_id),
      client
        .from('calibration_measurements')
        .select('*')
        .eq('work_order_id', parsed.data.work_order_id)
        .order('point_index', { ascending: true })
        .order('recorded_at', { ascending: true }),
      client
        .from('work_order_reference_standards')
        .select('certificate_number_snapshot, due_date_snapshot, traceability_snapshot, reference_standard:reference_standards(name, asset_tag, serial_number, certificate_number, traceability_source, calibration_date, next_due_date)')
        .eq('work_order_id', parsed.data.work_order_id),
      client
        .from('calibration_uncertainty_budgets')
        .select('*')
        .eq('work_order_id', parsed.data.work_order_id)
        .order('created_at', { ascending: true }),
    ]);

    const wo = woRes.data;
    if (woRes.error || !wo) {
      res.status(404).json({ error: 'Work order not found.' });
      return;
    }

    const approvedQa = (qaRes.data || [])[0];
    if (wo.status !== 'completed' || !approvedQa) {
      res.status(400).json({
        error: 'Certificates can only be issued after QA formally approves the work order.',
        code: 'QA_APPROVAL_REQUIRED',
      });
      return;
    }

    if ((existingCertRes.data || []).length > 0) {
      res.status(409).json({
        error: `An active certificate (${existingCertRes.data![0].document_reference}) already exists for this work order revision 1. Use Revise to issue a new revision.`,
        code: 'DUPLICATE_CERTIFICATE',
      });
      return;
    }

    const measurements = (measRes.data || []) as Array<Record<string, unknown>>;
    const missingItems: string[] = [];
    if (measurements.length === 0) missingItems.push('at least one recorded measurement point');
    const customerObj = wo.customer as unknown as { name?: string } | null;
    const instObj = wo.instrument as unknown as Record<string, unknown> | null;
    if (!customerObj?.name) missingItems.push('customer name');
    if (!instObj?.name) missingItems.push('instrument name');
    const calDate = parsed.data.calibration_date || (wo.calibration_date as string | null) || '';
    if (!calDate) missingItems.push('calibration date');

    if (missingItems.length > 0) {
      res.status(400).json({
        error: `Cannot issue certificate — missing mandatory data: ${missingItems.join(', ')}.`,
        code: 'MISSING_MANDATORY_DATA',
        missing: missingItems,
      });
      return;
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const codeHint = rawToken.slice(-6).toUpperCase();
    const appBase = (process.env.APP_URL || '').replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
    const verificationUrl = `${appBase}/verify/${rawToken}`;
    const issuedAt = new Date().toISOString();

    const settings = (settingsRes.data || null) as Record<string, unknown> | null;
    const dueDate =
      parsed.data.due_date ||
      calculateNextDueDate(calDate, (instObj?.calibration_interval_months as number | null) ?? null) ||
      (wo.due_date as string | null) ||
      null;

    const fnMap = new Map<string, Record<string, unknown>>();
    for (const f of (fnRes.data || []) as Array<Record<string, unknown>>) {
      fnMap.set(String(f.id), f);
    }

    const qaReviewerObj = approvedQa.reviewer as unknown as { full_name?: string; email?: string } | null;
    const qaReviewerName = qaReviewerObj?.full_name || qaReviewerObj?.email || req.userProfile!.full_name || req.userProfile!.email;
    const signatoryName =
      parsed.data.authorized_signatory_name ||
      (settings?.default_signatory_name as string | null) ||
      qaReviewerName;
    const signatoryTitle =
      parsed.data.authorized_signatory_title ||
      (settings?.default_signatory_title as string | null) ||
      'Quality Assurance Reviewer';
    const layoutConfig = (parsed.data.layout_config || {}) as CertificatePdfLayout;
    const decisionRuleText =
      parsed.data.decision_rule_text ||
      layoutConfig.decisionRule ||
      (settings?.decision_rule_default as string | null) ||
      'Simple acceptance: a measurement point is classified PASS when the reading falls within the specified lower and upper tolerance limits without guardband unless otherwise stated.';
    const showCustomerPublic =
      parsed.data.public_verify_show_customer ?? (settings?.public_verify_show_customer !== false);

    const { pdfInput, uncSummary, formCode } = buildDtcPdfInput({
      wo: wo as unknown as Record<string, unknown>,
      settings,
      fnMap,
      measurements,
      stdLinks: (stdLinkRes.data || []) as Array<Record<string, unknown>>,
      uncertaintyRows: (uncRes.data || []) as Array<Record<string, unknown>>,
      documentReference: parsed.data.document_reference,
      revisionNumber: 1,
      calibrationDate: calDate,
      dueDate,
      issuedAt,
      qaApprovedAtIso: approvedQa.reviewed_at || issuedAt,
      qaReviewerName,
      signatoryName,
      signatoryTitle,
      decisionRuleText,
      verificationUrl,
      verificationCodeHint: codeHint,
      layoutConfig,
    });

    const pdfBytes = await generateCertificatePdf(pdfInput);

    const storagePath = `certificates/${wo.customer_id}/${crypto.randomUUID()}.pdf`;
    const { error: uploadErr } = await client.storage
      .from('calibration-documents')
      .upload(storagePath, pdfBytes, { contentType: 'application/pdf', upsert: false });

    if (uploadErr) {
      res.status(500).json({ error: `Failed to store generated PDF: ${uploadErr.message}` });
      return;
    }

    const baseInsert: Record<string, unknown> = {
      work_order_id: wo.id,
      instrument_id: wo.instrument_id,
      customer_id: wo.customer_id,
      document_reference: parsed.data.document_reference,
      revision_number: 1,
      calibration_date: calDate,
      due_date: dueDate,
      authorized_signatory_name: signatoryName,
      authorized_signatory_title: signatoryTitle,
      layout_config: layoutConfig,
      environmental_summary: {
        temp_c: wo.environmental_temp_c,
        rh_pct: wo.environmental_rh_pct,
        pressure_hpa: wo.environmental_pressure_hpa,
      },
      uncertainty_summary: {
        combined_uc: uncSummary.combinedStandardUncertainty,
        coverage_k: uncSummary.coverageFactorK,
        expanded_u: uncSummary.expandedUncertainty,
        v_eff: uncSummary.effectiveDegreesOfFreedom,
      },
      storage_bucket: 'calibration-documents',
      storage_path: storagePath,
      verification_token_hash: tokenHash,
      verification_code_hint: codeHint,
      qr_enabled: true,
      status: 'issued',
      generated_by: req.userProfile!.id,
      form_code: formCode,
      decision_rule_text: decisionRuleText,
      public_verify_show_customer: showCustomerPublic,
      qa_approved_by: approvedQa.reviewer_id || req.userProfile!.id,
      qa_approved_at: approvedQa.reviewed_at || issuedAt,
      issued_at: issuedAt,
    };

    let insertRes = await client.from('certificates').insert(baseInsert).select().single();

    // Backwards-compatible retry if migration 20261223000003 has not been applied yet
    if (insertRes.error && insertRes.error.code === '42703') {
      const legacyInsert = { ...baseInsert };
      delete legacyInsert.generated_by;
      delete legacyInsert.form_code;
      delete legacyInsert.decision_rule_text;
      delete legacyInsert.public_verify_show_customer;
      insertRes = await client.from('certificates').insert(legacyInsert).select().single();
    }

    if (insertRes.error || !insertRes.data) {
      // Prevent orphaned PDFs & false-positive state: remove uploaded PDF on DB failure
      await client.storage.from('calibration-documents').remove([storagePath]);
      const isUniqueViolation = insertRes.error?.code === '23505';
      res.status(isUniqueViolation ? 409 : 500).json({
        error: isUniqueViolation
          ? 'Duplicate certificate number or active revision already exists for this work order.'
          : insertRes.error?.message || 'Certificate record creation failed. Uploaded PDF was rolled back.',
        code: isUniqueViolation ? 'DUPLICATE_CERTIFICATE' : insertRes.error?.code,
      });
      return;
    }

    const cert = insertRes.data;

    let instrumentSyncWarning: string | null = null;
    if (calDate && (req.userProfile!.role === 'Admin' || req.userProfile!.role === 'Manager')) {
      const { error: instSyncErr } = await client
        .from('instruments')
        .update({ last_calibration_date: calDate, ...(dueDate ? { next_due_date: dueDate } : {}), status: 'active' })
        .eq('id', wo.instrument_id);
      if (instSyncErr) {
        instrumentSyncWarning = instSyncErr.message;
      }
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'certificate.issued',
      entityType: 'certificates',
      entityId: cert.id,
      metadata: {
        document_reference: cert.document_reference,
        work_order_id: wo.id,
        revision_number: 1,
        due_date: dueDate,
        form_code: formCode,
      },
    });

    res.status(201).json({
      certificate: cert,
      verificationUrl,
      ...(instrumentSyncWarning ? { instrumentSyncWarning } : {}),
    });
  }
);

operationsRouter.get(
  '/certificates/:id/signed-url',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid certificate id.' });
      return;
    }

    const client = req.supabaseClient!;
    const { data: cert, error } = await client
      .from('certificates')
      .select('id, document_reference, storage_bucket, storage_path, status')
      .eq('id', idCheck.data)
      .single();

    if (error || !cert || !cert.storage_path) {
      res.status(404).json({ error: 'Certificate PDF not found or access denied.' });
      return;
    }

    if (req.userProfile!.role === 'Customer' && cert.status !== 'issued') {
      res.status(403).json({ error: 'Only issued certificates are available for customer download.' });
      return;
    }

    const ttlSeconds = 300;
    const { data: signed, error: signErr } = await client.storage
      .from(cert.storage_bucket)
      .createSignedUrl(cert.storage_path, ttlSeconds);

    if (signErr || !signed?.signedUrl) {
      res.status(500).json({ error: signErr?.message || 'Unable to generate short-lived download URL.' });
      return;
    }

    res.json({
      signedUrl: signed.signedUrl,
      expiresIn: ttlSeconds,
      documentReference: cert.document_reference,
    });
  }
);

operationsRouter.get(
  '/certificates/:id/download',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid certificate id.' });
      return;
    }

    const client = req.supabaseClient!;
    const { data: cert, error } = await client
      .from('certificates')
      .select('id, document_reference, storage_bucket, storage_path, status')
      .eq('id', idCheck.data)
      .single();

    if (error || !cert || !cert.storage_path) {
      res.status(404).json({ error: 'Certificate PDF not found or access denied.' });
      return;
    }

    if (req.userProfile!.role === 'Customer' && cert.status !== 'issued') {
      res.status(403).json({ error: 'Only issued certificates are available for customer download.' });
      return;
    }

    const { data: blob, error: dlErr } = await client.storage
      .from(cert.storage_bucket)
      .download(cert.storage_path);

    if (dlErr || !blob) {
      res.status(500).json({ error: 'Failed to retrieve certificate file from storage.' });
      return;
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    const safeName = (cert.document_reference || cert.id).replace(/[^a-zA-Z0-9._-]/g, '_');
    const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}.pdf"`);
    res.send(buffer);
  }
);

operationsRouter.post(
  '/certificates/:id/revoke',
  requireAuth,
  requireRole(['QA', 'Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = z.object({ reason: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Valid certificate id and revocation reason (min 3 characters) are required.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('certificates')
      .update({
        status: 'revoked',
        revoked_at: new Date().toISOString(),
        revocation_reason: parsed.data.reason,
      })
      .eq('id', idCheck.data)
      .select('id, document_reference, status, revoked_at, revocation_reason')
      .single();

    if (error || !data) {
      res.status(404).json({ error: 'Certificate not found.' });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'certificate.revoked',
      entityType: 'certificates',
      entityId: idCheck.data,
      metadata: {
        document_reference: data.document_reference,
        reason: parsed.data.reason,
        revoked_by: req.userProfile!.full_name || req.userProfile!.email,
      },
    });

    res.json({ certificate: data });
  }
);

operationsRouter.post(
  '/certificates/:id/revise',
  requireAuth,
  requireRole(['QA', 'Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = z
      .object({
        document_reference: z.string().trim().min(2).max(80),
        reason: z.string().trim().min(3).max(300),
        calibration_date: z.string().date().optional().nullable().or(z.literal('')),
        due_date: z.string().date().optional().nullable().or(z.literal('')),
        authorized_signatory_name: z.string().trim().max(120).optional().nullable(),
        authorized_signatory_title: z.string().trim().max(120).optional().nullable(),
        decision_rule_text: z.string().trim().max(1200).optional().nullable(),
        public_verify_show_customer: z.boolean().optional(),
        layout_config: z.record(z.string(), z.unknown()).optional(),
      })
      .safeParse(req.body);

    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Valid certificate id, new document reference, and revision reason are required.' });
      return;
    }

    const client = req.supabaseClient!;
    const { data: prevCert, error: prevErr } = await client
      .from('certificates')
      .select('id, work_order_id, instrument_id, customer_id, status, revision_number, calibration_date, due_date, layout_config')
      .eq('id', idCheck.data)
      .single();

    if (prevErr || !prevCert) {
      res.status(404).json({ error: 'Original certificate not found.' });
      return;
    }

    const [woRes, qaRes, settingsRes, fnRes, measRes, stdLinkRes, uncRes] = await Promise.all([
      client
        .from('work_orders')
        .select(
          `
          *,
          customer:customers(name, address, city, contact_person),
          instrument:instruments(*),
          assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)
        `
        )
        .eq('id', prevCert.work_order_id)
        .single(),
      client
        .from('qa_reviews')
        .select('id, decision, reviewed_at, reviewer_id, reviewer:profiles(full_name, email)')
        .eq('work_order_id', prevCert.work_order_id)
        .eq('decision', 'approved')
        .order('reviewed_at', { ascending: false })
        .limit(1),
      client.from('lab_settings').select('*').eq('id', 1).maybeSingle(),
      client.from('calibration_functions').select('id, name, unit, range_min, range_max').eq('work_order_id', prevCert.work_order_id),
      client
        .from('calibration_measurements')
        .select('*')
        .eq('work_order_id', prevCert.work_order_id)
        .order('point_index', { ascending: true })
        .order('recorded_at', { ascending: true }),
      client
        .from('work_order_reference_standards')
        .select('certificate_number_snapshot, due_date_snapshot, traceability_snapshot, reference_standard:reference_standards(name, asset_tag, serial_number, certificate_number, traceability_source, calibration_date, next_due_date)')
        .eq('work_order_id', prevCert.work_order_id),
      client
        .from('calibration_uncertainty_budgets')
        .select('*')
        .eq('work_order_id', prevCert.work_order_id)
        .order('created_at', { ascending: true }),
    ]);

    const wo = woRes.data;
    if (woRes.error || !wo) {
      res.status(404).json({ error: 'Linked work order not found.' });
      return;
    }

    const approvedQa = (qaRes.data || [])[0];
    if (wo.status !== 'completed' || !approvedQa) {
      res.status(400).json({
        error: 'Revised certificates require an active QA approval on the linked work order.',
        code: 'QA_APPROVAL_REQUIRED',
      });
      return;
    }

    const nextRevision = Number(prevCert.revision_number ?? 1) + 1;
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const codeHint = rawToken.slice(-6).toUpperCase();
    const appBase = (process.env.APP_URL || '').replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
    const verificationUrl = `${appBase}/verify/${rawToken}`;
    const issuedAt = new Date().toISOString();

    const settings = (settingsRes.data || null) as Record<string, unknown> | null;
    const instObj = wo.instrument as unknown as Record<string, unknown> | null;
    const calDate = parsed.data.calibration_date || prevCert.calibration_date || (wo.calibration_date as string | null) || '';
    if (!calDate) {
      res.status(400).json({ error: 'Calibration date is required to issue a revised certificate.' });
      return;
    }

    const dueDate =
      parsed.data.due_date ||
      prevCert.due_date ||
      calculateNextDueDate(calDate, (instObj?.calibration_interval_months as number | null) ?? null) ||
      null;

    const fnMap = new Map<string, Record<string, unknown>>();
    for (const f of (fnRes.data || []) as Array<Record<string, unknown>>) {
      fnMap.set(String(f.id), f);
    }

    const qaReviewerObj = approvedQa.reviewer as unknown as { full_name?: string; email?: string } | null;
    const qaReviewerName = qaReviewerObj?.full_name || qaReviewerObj?.email || req.userProfile!.full_name || req.userProfile!.email;
    const signatoryName =
      parsed.data.authorized_signatory_name ||
      (settings?.default_signatory_name as string | null) ||
      qaReviewerName;
    const signatoryTitle =
      parsed.data.authorized_signatory_title ||
      (settings?.default_signatory_title as string | null) ||
      'Quality Assurance Reviewer';
    const layoutConfig = (parsed.data.layout_config || prevCert.layout_config || {}) as CertificatePdfLayout;
    const decisionRuleText =
      parsed.data.decision_rule_text ||
      layoutConfig.decisionRule ||
      (settings?.decision_rule_default as string | null) ||
      'Simple acceptance: a measurement point is classified PASS when the reading falls within the specified lower and upper tolerance limits without guardband unless otherwise stated.';
    const showCustomerPublic =
      parsed.data.public_verify_show_customer ?? (settings?.public_verify_show_customer !== false);

    const { pdfInput, uncSummary, formCode } = buildDtcPdfInput({
      wo: wo as unknown as Record<string, unknown>,
      settings,
      fnMap,
      measurements: (measRes.data || []) as Array<Record<string, unknown>>,
      stdLinks: (stdLinkRes.data || []) as Array<Record<string, unknown>>,
      uncertaintyRows: (uncRes.data || []) as Array<Record<string, unknown>>,
      documentReference: parsed.data.document_reference,
      revisionNumber: nextRevision,
      revisionReason: parsed.data.reason,
      calibrationDate: calDate,
      dueDate,
      issuedAt,
      qaApprovedAtIso: approvedQa.reviewed_at || issuedAt,
      qaReviewerName,
      signatoryName,
      signatoryTitle,
      decisionRuleText,
      verificationUrl,
      verificationCodeHint: codeHint,
      layoutConfig,
    });

    const pdfBytes = await generateCertificatePdf(pdfInput);

    const storagePath = `certificates/${wo.customer_id}/${crypto.randomUUID()}.pdf`;
    const { error: uploadErr } = await client.storage
      .from('calibration-documents')
      .upload(storagePath, pdfBytes, { contentType: 'application/pdf', upsert: false });

    if (uploadErr) {
      res.status(500).json({ error: `Failed to store revised PDF: ${uploadErr.message}` });
      return;
    }

    const baseInsert: Record<string, unknown> = {
      work_order_id: wo.id,
      instrument_id: wo.instrument_id,
      customer_id: wo.customer_id,
      document_reference: parsed.data.document_reference,
      previous_certificate_id: prevCert.id,
      revision_number: nextRevision,
      revision_reason: parsed.data.reason,
      calibration_date: calDate,
      due_date: dueDate,
      authorized_signatory_name: signatoryName,
      authorized_signatory_title: signatoryTitle,
      layout_config: layoutConfig,
      environmental_summary: {
        temp_c: wo.environmental_temp_c,
        rh_pct: wo.environmental_rh_pct,
        pressure_hpa: wo.environmental_pressure_hpa,
      },
      uncertainty_summary: {
        combined_uc: uncSummary.combinedStandardUncertainty,
        coverage_k: uncSummary.coverageFactorK,
        expanded_u: uncSummary.expandedUncertainty,
        v_eff: uncSummary.effectiveDegreesOfFreedom,
      },
      storage_bucket: 'calibration-documents',
      storage_path: storagePath,
      verification_token_hash: tokenHash,
      verification_code_hint: codeHint,
      qr_enabled: true,
      status: 'issued',
      generated_by: req.userProfile!.id,
      form_code: formCode,
      decision_rule_text: decisionRuleText,
      public_verify_show_customer: showCustomerPublic,
      qa_approved_by: approvedQa.reviewer_id || req.userProfile!.id,
      qa_approved_at: approvedQa.reviewed_at || issuedAt,
      issued_at: issuedAt,
    };

    let insertRes = await client.from('certificates').insert(baseInsert).select().single();
    if (insertRes.error && insertRes.error.code === '42703') {
      const legacyInsert = { ...baseInsert };
      delete legacyInsert.generated_by;
      delete legacyInsert.form_code;
      delete legacyInsert.decision_rule_text;
      delete legacyInsert.public_verify_show_customer;
      insertRes = await client.from('certificates').insert(legacyInsert).select().single();
    }

    if (insertRes.error || !insertRes.data) {
      await client.storage.from('calibration-documents').remove([storagePath]);
      const isUniqueViolation = insertRes.error?.code === '23505';
      res.status(isUniqueViolation ? 409 : 500).json({
        error: isUniqueViolation
          ? 'Duplicate certificate number or active revision already exists.'
          : insertRes.error?.message || 'Revised certificate record creation failed. Uploaded PDF was rolled back.',
        code: isUniqueViolation ? 'DUPLICATE_CERTIFICATE' : insertRes.error?.code,
      });
      return;
    }

    const newCert = insertRes.data;

    // Preserve previous certificate record and mark it superseded/revoked
    const supersedePayload: Record<string, unknown> = {
      status: 'revoked',
      revoked_at: issuedAt,
      revocation_reason: `Superseded by ${parsed.data.document_reference}: ${parsed.data.reason}`,
      superseded_by_certificate_id: newCert.id,
    };
    const supRes = await client.from('certificates').update(supersedePayload).eq('id', prevCert.id);
    if (supRes.error && supRes.error.code === '42703') {
      delete supersedePayload.superseded_by_certificate_id;
      await client.from('certificates').update(supersedePayload).eq('id', prevCert.id);
    }

    let instrumentSyncWarning: string | null = null;
    if (calDate && (req.userProfile!.role === 'Admin' || req.userProfile!.role === 'Manager')) {
      const { error: instSyncErr } = await client
        .from('instruments')
        .update({ last_calibration_date: calDate, ...(dueDate ? { next_due_date: dueDate } : {}), status: 'active' })
        .eq('id', wo.instrument_id);
      if (instSyncErr) {
        instrumentSyncWarning = instSyncErr.message;
      }
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'certificate.revised',
      entityType: 'certificates',
      entityId: newCert.id,
      metadata: {
        previous_certificate_id: prevCert.id,
        revision_number: nextRevision,
        document_reference: newCert.document_reference,
        reason: parsed.data.reason,
      },
    });

    res.status(201).json({
      certificate: newCert,
      verificationUrl,
      ...(instrumentSyncWarning ? { instrumentSyncWarning } : {}),
    });
  }
);

// ----------------------------------------------------------------------------
// 7. PUBLIC QR VERIFICATION ENDPOINT (HASHED TOKEN LOOKUP, NON-PII RESPONSE)
// ----------------------------------------------------------------------------
operationsRouter.get('/verify/:token', async (req: Request, res: Response) => {
  const token = (req.params.token || '').trim();
  if (!/^[a-fA-F0-9]{64}$/.test(token)) {
    res.status(400).json({ valid: false, reason: 'invalid_token' });
    return;
  }

  const config = getServerSupabaseConfig();
  if (!config.isConfigured) {
    res.status(503).json({
      valid: false,
      reason: 'unconfigured',
      message: 'Supabase backend is not configured.',
    });
    return;
  }

  try {
    const tokenHash = crypto.createHash('sha256').update(token.toLowerCase()).digest('hex');
    const client = config.hasServiceRole
      ? createServiceRoleClient()
      : createClient(config.url, config.anonKey, {
          auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
        });

    const { data, error } = await client.rpc('verify_certificate_by_hash', {
      p_token_hash: tokenHash,
    });

    if (error) {
      res.status(500).json({ valid: false, reason: 'lookup_failed' });
      return;
    }

    res.json(data);
  } catch {
    res.status(500).json({ valid: false, reason: 'lookup_failed' });
  }
});

// ----------------------------------------------------------------------------
// 8. AUDIT LOGS & USER MANAGEMENT
// ----------------------------------------------------------------------------
operationsRouter.get(
  '/audit-logs',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const { data, error } = await req.supabaseClient!
      .from('audit_logs')
      .select('id, actor_id, action, entity_type, entity_id, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      res.status(500).json({ error: 'Failed to load audit logs.' });
      return;
    }
    res.json({ auditLogs: data || [] });
  }
);

// ----------------------------------------------------------------------------
// 9. OOT EVENTS & REPORTS SUMMARY
// ----------------------------------------------------------------------------
const ootEventCreateSchema = z.object({
  instrument_id: z.string().uuid(),
  work_order_id: z.string().uuid().optional().nullable().or(z.literal('')),
  description: z.string().trim().min(3).max(1000),
  impact_notes: z.string().trim().max(1000).optional().nullable(),
  severity: z.enum(['minor', 'major', 'critical']).default('major'),
  root_cause: z.string().trim().max(1000).optional().nullable(),
  corrective_action: z.string().trim().max(1000).optional().nullable(),
  preventive_action: z.string().trim().max(1000).optional().nullable(),
  assigned_to: z.string().uuid().optional().nullable().or(z.literal('')),
  due_date: z.string().date().optional().nullable().or(z.literal('')),
  as_found_summary: z.string().trim().max(500).optional().nullable(),
});

operationsRouter.get(
  '/oot-events',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const { data, error } = await req.supabaseClient!
      .from('oot_events')
      .select('*, instrument:instruments(name, asset_tag), work_order:work_orders(reference_code), assignee:profiles!oot_events_assigned_to_fkey(full_name)')
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to load OOT events.', code: error.code });
      return;
    }
    res.json({ ootEvents: data || [] });
  }
);

operationsRouter.post(
  '/oot-events',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = ootEventCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid OOT event payload.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('oot_events')
      .insert({
        ...parsed.data,
        work_order_id: parsed.data.work_order_id || null,
        assigned_to: parsed.data.assigned_to || null,
        due_date: parsed.data.due_date || null,
        reported_by: req.userProfile!.id,
      })
      .select('*, instrument:instruments(name, asset_tag), work_order:work_orders(reference_code), assignee:profiles!oot_events_assigned_to_fkey(full_name)')
      .single();

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to record OOT event.', code: error.code });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'oot_event.created',
      entityType: 'oot_events',
      entityId: data.id,
      metadata: { instrument_id: data.instrument_id, work_order_id: data.work_order_id, severity: data.severity },
    });

    res.status(201).json({ ootEvent: data });
  }
);

operationsRouter.patch(
  '/oot-events/:id',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = z
      .object({
        status: z.enum(['open', 'under_review', 'closed']).optional(),
        severity: z.enum(['minor', 'major', 'critical']).optional(),
        description: z.string().trim().min(3).max(1000).optional(),
        impact_notes: z.string().trim().max(1000).optional().nullable(),
        root_cause: z.string().trim().max(1000).optional().nullable(),
        corrective_action: z.string().trim().max(1000).optional().nullable(),
        preventive_action: z.string().trim().max(1000).optional().nullable(),
        assigned_to: z.string().uuid().optional().nullable().or(z.literal('')),
        due_date: z.string().date().optional().nullable().or(z.literal('')),
        as_found_summary: z.string().trim().max(500).optional().nullable(),
      })
      .safeParse(req.body);

    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid OOT event update payload.' });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (updateData.assigned_to === '') updateData.assigned_to = null;
    if (updateData.due_date === '') updateData.due_date = null;
    if (parsed.data.status === 'closed') {
      updateData.resolved_by = req.userProfile!.id;
      updateData.resolved_at = new Date().toISOString();
    }

    const { data, error } = await req.supabaseClient!
      .from('oot_events')
      .update(updateData)
      .eq('id', idCheck.data)
      .select()
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({ error: error?.message || 'OOT event not found.', code: error?.code });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'oot_event.updated',
      entityType: 'oot_events',
      entityId: data.id,
      metadata: { status: data.status, fields: Object.keys(updateData) },
    });

    res.json({ ootEvent: data });
  }
);

operationsRouter.delete(
  '/oot-events/:id',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid OOT event identifier.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('oot_events')
      .delete()
      .eq('id', idCheck.data)
      .select('id')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({ error: error?.message || 'OOT event not found.', code: error?.code });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'oot_event.deleted',
      entityType: 'oot_events',
      entityId: data.id,
    });

    res.json({ deleted: true, id: data.id });
  }
);

operationsRouter.get(
  '/reports/summary',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const client = req.supabaseClient!;
    const [customers, instruments, standards, workOrders, certificates, ootEvents] =
      await Promise.all([
        client.from('customers').select('id', { head: true, count: 'exact' }),
        client.from('instruments').select('id', { head: true, count: 'exact' }),
        client.from('reference_standards').select('id', { head: true, count: 'exact' }),
        client.from('work_orders').select('id', { head: true, count: 'exact' }),
        client.from('certificates').select('id', { head: true, count: 'exact' }),
        client.from('oot_events').select('id', { head: true, count: 'exact' }),
      ]);

    const firstError =
      customers.error ||
      instruments.error ||
      standards.error ||
      workOrders.error ||
      certificates.error ||
      ootEvents.error;
    if (firstError) {
      res.status(500).json({ error: firstError.message || 'Failed to compile reports summary.', code: firstError.code });
      return;
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'report.summary_accessed',
      entityType: 'reports',
    });

    res.json({
      generatedAt: new Date().toISOString(),
      counts: {
        customers: customers.count ?? 0,
        instruments: instruments.count ?? 0,
        reference_standards: standards.count ?? 0,
        work_orders: workOrders.count ?? 0,
        certificates: certificates.count ?? 0,
        oot_events: ootEvents.count ?? 0,
      },
    });
  }
);

operationsRouter.get(
  '/staff/assignable',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const { data, error } = await req.supabaseClient!
      .from('profiles')
      .select('id, full_name, role')
      .in('role', ['Admin', 'Manager', 'Technician', 'QA'])
      .eq('is_active', true)
      .order('full_name', { ascending: true });

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to load staff list.', code: error.code });
      return;
    }

    res.json({ staff: data || [] });
  }
);

operationsRouter.get(
  '/users',
  requireAuth,
  requireRole(['Admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const { data, error } = await req.supabaseClient!
      .from('profiles')
      .select('id, email, full_name, role, department, phone, customer_id, is_active, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: 'Failed to load user profiles.' });
      return;
    }
    res.json({ users: data || [] });
  }
);

operationsRouter.patch(
  '/users/:id/role',
  requireAuth,
  requireRole(['Admin']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = z
      .object({
        role: z.enum(['Admin', 'Manager', 'Technician', 'QA', 'Customer']),
        is_active: z.boolean().optional(),
        customer_id: z.string().uuid().optional().nullable(),
      })
      .safeParse(req.body);

    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid role update request.' });
      return;
    }

    if (idCheck.data === req.userProfile!.id) {
      if (parsed.data.role !== req.userProfile!.role || parsed.data.is_active === false) {
        res.status(400).json({
          error: 'Users cannot change their own role or deactivate their own account.',
          code: 'SELF_MODIFICATION_BLOCKED',
        });
        return;
      }
    }

    const { data: existing } = await req.supabaseClient!
      .from('profiles')
      .select('role, is_active')
      .eq('id', idCheck.data)
      .single();

    const { data, error } = await req.supabaseClient!
      .from('profiles')
      .update(parsed.data)
      .eq('id', idCheck.data)
      .select('id, email, full_name, role, is_active, customer_id')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({
        error: error?.message || 'User profile not found.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'user.role_updated',
      entityType: 'profiles',
      entityId: idCheck.data,
      metadata: {
        previous_role: existing?.role ?? null,
        new_role: parsed.data.role,
        is_active: parsed.data.is_active,
      },
    });

    res.json({ user: data });
  }
);
