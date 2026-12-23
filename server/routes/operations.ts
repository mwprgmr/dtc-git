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
import { generateCertificatePdf } from '../utils/pdfCertificate.ts';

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

    const { error } = await anonClient
      .from('profiles')
      .select('id', { head: true, count: 'exact' })
      .limit(1);

    if (error) {
      const schemaMissing =
        error.code === '42P01' || error.message.toLowerCase().includes('does not exist');
      res.json({
        envConfigured: true,
        reachable: !error.message.toLowerCase().includes('fetch failed'),
        schemaReady: false,
        message: schemaMissing
          ? 'Connected to Supabase, but foundation migration tables are missing.'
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
      client.from('instruments').select('id', { head: true, count: 'exact' }).eq('customer_id', idCheck.data),
      client.from('work_orders').select('id', { head: true, count: 'exact' }).eq('customer_id', idCheck.data),
    ]);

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
    .select(
      'id, customer_id, asset_tag, name, manufacturer, model, serial_number, category, location, calibration_interval_months, last_calibration_date, next_due_date, status, notes, created_at, customer:customers(name)'
    )
    .order('created_at', { ascending: false });

  if (error) {
    res.status(500).json({ error: 'Failed to load instruments.' });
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

    const payload = {
      ...parsed.data,
      last_calibration_date: parsed.data.last_calibration_date || null,
      next_due_date: parsed.data.next_due_date || null,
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
      client.from('work_orders').select('id', { head: true, count: 'exact' }).eq('instrument_id', idCheck.data),
      client.from('certificates').select('id', { head: true, count: 'exact' }).eq('instrument_id', idCheck.data),
    ]);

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
      client.from('certificates').select('id', { head: true, count: 'exact' }).eq('work_order_id', idCheck.data),
      client.from('qa_reviews').select('id', { head: true, count: 'exact' }).eq('work_order_id', idCheck.data),
    ]);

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
        .select('id, document_reference, status, verification_code_hint, issued_at, revoked_at, storage_path')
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
// 6. CERTIFICATES (REAL PDF + HASHED QR TOKEN + SUPABASE STORAGE)
// ----------------------------------------------------------------------------
operationsRouter.get('/certificates', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { data, error } = await req.supabaseClient!
    .from('certificates')
    .select(
      `
      id, work_order_id, instrument_id, customer_id, document_reference,
      storage_bucket, storage_path, verification_code_hint, qr_enabled,
      status, qa_approved_by, qa_approved_at, issued_at, revoked_at, revocation_reason, created_at,
      customer:customers(name),
      instrument:instruments(name, asset_tag),
      work_order:work_orders(reference_code)
    `
    )
    .order('created_at', { ascending: false });

  if (error) {
    res.status(500).json({ error: 'Failed to load certificates.' });
    return;
  }
  res.json({ certificates: data || [] });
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
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Work order id and user-supplied document reference are required.' });
      return;
    }

    const client = req.supabaseClient!;
    const { data: wo, error: woErr } = await client
      .from('work_orders')
      .select(
        `
        id, reference_code, status, customer_id, instrument_id,
        customer:customers(name),
        instrument:instruments(name, asset_tag, serial_number, manufacturer, model)
      `
      )
      .eq('id', parsed.data.work_order_id)
      .single();

    if (woErr || !wo) {
      res.status(404).json({ error: 'Work order not found.' });
      return;
    }
    if (wo.status !== 'completed') {
      res.status(400).json({
        error: 'Certificates can only be generated from QA-approved (completed) work orders.',
      });
      return;
    }

    const { data: measurements } = await client
      .from('calibration_measurements')
      .select('parameter_name, unit, nominal_value, reference_value, indicated_value, notes')
      .eq('work_order_id', wo.id)
      .order('recorded_at', { ascending: true });

    // Generate cryptographically random verification token; store ONLY SHA-256 hash
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const codeHint = rawToken.slice(-6).toUpperCase();

    const appBase = (process.env.APP_URL || '').replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
    const verificationUrl = `${appBase}/verify/${rawToken}`;
    const issuedAt = new Date().toISOString();

    const customerObj = wo.customer as unknown as { name?: string } | null;
    const instrumentObj = wo.instrument as unknown as {
      name?: string;
      asset_tag?: string | null;
      serial_number?: string | null;
      manufacturer?: string | null;
      model?: string | null;
    } | null;

    const pdfBytes = await generateCertificatePdf({
      documentReference: parsed.data.document_reference,
      workOrderReference: wo.reference_code || wo.id.slice(0, 8),
      customerName: customerObj?.name || 'Customer',
      instrumentName: instrumentObj?.name || 'Instrument',
      assetTag: instrumentObj?.asset_tag || '',
      serialNumber: instrumentObj?.serial_number || '',
      manufacturer: instrumentObj?.manufacturer || '',
      model: instrumentObj?.model || '',
      issuedAtIso: issuedAt,
      qaReviewerName: req.userProfile!.full_name || req.userProfile!.email,
      verificationUrl,
      measurements: measurements || [],
    });

    const storagePath = `certificates/${wo.customer_id}/${crypto.randomUUID()}.pdf`;
    const { error: uploadErr } = await client.storage
      .from('calibration-documents')
      .upload(storagePath, pdfBytes, {
        contentType: 'application/pdf',
        upsert: false,
      });

    if (uploadErr) {
      res.status(500).json({ error: `Failed to store generated PDF: ${uploadErr.message}` });
      return;
    }

    const { data: cert, error: certErr } = await client
      .from('certificates')
      .insert({
        work_order_id: wo.id,
        instrument_id: wo.instrument_id,
        customer_id: wo.customer_id,
        document_reference: parsed.data.document_reference,
        storage_bucket: 'calibration-documents',
        storage_path: storagePath,
        verification_token_hash: tokenHash,
        verification_code_hint: codeHint,
        qr_enabled: true,
        status: 'issued',
        qa_approved_by: req.userProfile!.id,
        qa_approved_at: issuedAt,
        issued_at: issuedAt,
      })
      .select()
      .single();

    if (certErr) {
      res.status(500).json({ error: 'PDF stored, but certificate record creation failed.' });
      return;
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'certificate.issued',
      entityType: 'certificates',
      entityId: cert.id,
      metadata: { document_reference: cert.document_reference, work_order_id: wo.id },
    });

    res.status(201).json({
      certificate: cert,
      verificationUrl,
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
      .select('id, document_reference, storage_bucket, storage_path')
      .eq('id', idCheck.data)
      .single();

    if (error || !cert || !cert.storage_path) {
      res.status(404).json({ error: 'Certificate PDF not found.' });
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
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.pdf"`);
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
      res.status(400).json({ error: 'Valid certificate id and revocation reason are required.' });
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
      .select('id, status, revoked_at')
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
      metadata: { reason: parsed.data.reason },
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
        reason: z.string().trim().min(3).max(300).optional().nullable(),
      })
      .safeParse(req.body);

    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Valid certificate id and user-assigned document reference are required.' });
      return;
    }

    const client = req.supabaseClient!;
    const { data: prevCert, error: prevErr } = await client
      .from('certificates')
      .select('id, work_order_id, instrument_id, customer_id, status, revision_number')
      .eq('id', idCheck.data)
      .single();

    if (prevErr || !prevCert) {
      res.status(404).json({ error: 'Original certificate not found.' });
      return;
    }

    const { data: wo, error: woErr } = await client
      .from('work_orders')
      .select(
        `
        id, reference_code, status, customer_id, instrument_id,
        customer:customers(name),
        instrument:instruments(name, asset_tag, serial_number, manufacturer, model)
      `
      )
      .eq('id', prevCert.work_order_id)
      .single();

    if (woErr || !wo) {
      res.status(404).json({ error: 'Linked work order not found.' });
      return;
    }

    const { data: measurements } = await client
      .from('calibration_measurements')
      .select('parameter_name, unit, nominal_value, reference_value, indicated_value, notes')
      .eq('work_order_id', wo.id)
      .order('recorded_at', { ascending: true });

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const codeHint = rawToken.slice(-6).toUpperCase();
    const appBase = (process.env.APP_URL || '').replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
    const verificationUrl = `${appBase}/verify/${rawToken}`;
    const issuedAt = new Date().toISOString();

    const customerObj = wo.customer as unknown as { name?: string } | null;
    const instrumentObj = wo.instrument as unknown as {
      name?: string;
      asset_tag?: string | null;
      serial_number?: string | null;
      manufacturer?: string | null;
      model?: string | null;
    } | null;

    const pdfBytes = await generateCertificatePdf({
      documentReference: parsed.data.document_reference,
      workOrderReference: wo.reference_code || wo.id.slice(0, 8),
      customerName: customerObj?.name || 'Customer',
      instrumentName: instrumentObj?.name || 'Instrument',
      assetTag: instrumentObj?.asset_tag || '',
      serialNumber: instrumentObj?.serial_number || '',
      manufacturer: instrumentObj?.manufacturer || '',
      model: instrumentObj?.model || '',
      issuedAtIso: issuedAt,
      qaReviewerName: req.userProfile!.full_name || req.userProfile!.email,
      verificationUrl,
      measurements: measurements || [],
    });

    const storagePath = `certificates/${wo.customer_id}/${crypto.randomUUID()}.pdf`;
    const { error: uploadErr } = await client.storage
      .from('calibration-documents')
      .upload(storagePath, pdfBytes, { contentType: 'application/pdf', upsert: false });

    if (uploadErr) {
      res.status(500).json({ error: `Failed to store revised PDF: ${uploadErr.message}` });
      return;
    }

    const nextRevision = Number(prevCert.revision_number ?? 1) + 1;
    const { data: newCert, error: insertErr } = await client
      .from('certificates')
      .insert({
        work_order_id: wo.id,
        instrument_id: wo.instrument_id,
        customer_id: wo.customer_id,
        document_reference: parsed.data.document_reference,
        previous_certificate_id: prevCert.id,
        revision_number: nextRevision,
        storage_bucket: 'calibration-documents',
        storage_path: storagePath,
        verification_token_hash: tokenHash,
        verification_code_hint: codeHint,
        qr_enabled: true,
        status: 'issued',
        qa_approved_by: req.userProfile!.id,
        qa_approved_at: issuedAt,
        issued_at: issuedAt,
      })
      .select()
      .single();

    if (insertErr) {
      res.status(500).json({
        error: insertErr.message || 'Revised certificate record creation failed.',
        code: insertErr.code,
      });
      return;
    }

    if (prevCert.status === 'issued') {
      await client
        .from('certificates')
        .update({
          status: 'revoked',
          revoked_at: issuedAt,
          revocation_reason: parsed.data.reason || `Superseded by revision ${parsed.data.document_reference}`,
        })
        .eq('id', prevCert.id);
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
      },
    });

    res.status(201).json({ certificate: newCert, verificationUrl });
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
});

operationsRouter.get(
  '/oot-events',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const { data, error } = await req.supabaseClient!
      .from('oot_events')
      .select('*, instrument:instruments(name, asset_tag), work_order:work_orders(reference_code)')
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
        instrument_id: parsed.data.instrument_id,
        work_order_id: parsed.data.work_order_id || null,
        description: parsed.data.description,
        impact_notes: parsed.data.impact_notes || null,
        reported_by: req.userProfile!.id,
      })
      .select('*, instrument:instruments(name, asset_tag), work_order:work_orders(reference_code)')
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
      metadata: { instrument_id: data.instrument_id, work_order_id: data.work_order_id },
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
        description: z.string().trim().min(3).max(1000).optional(),
        impact_notes: z.string().trim().max(1000).optional().nullable(),
      })
      .safeParse(req.body);

    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid OOT event update payload.' });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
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
