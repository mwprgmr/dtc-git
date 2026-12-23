import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';
import { recordAuditLog } from '../utils/audit.ts';
import {
  calculateNextDueDate,
  calculatePointMetrics,
  calculateUncertaintyBudget,
  summarizeAcceptance,
  type ToleranceMode,
  type UncertaintyDistribution,
} from '../../src/lib/metrology.ts';

export const labWorkflowRouter = Router();

const uuidParam = z.string().uuid();

function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sendCsv(res: Response, filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((row) => row.map(csvEscape).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(lines.join('\r\n'));
}

// ----------------------------------------------------------------------------
// 1. LAB SETTINGS & ATOMIC NUMBERING
// ----------------------------------------------------------------------------
const labSettingsSchema = z.object({
  company_name: z.string().trim().min(2).max(160).optional(),
  lab_division: z.string().trim().min(2).max(160).optional(),
  address: z.string().trim().min(2).max(260).optional(),
  phone: z.string().trim().max(60).optional().nullable(),
  fax: z.string().trim().max(60).optional().nullable(),
  email: z.string().trim().email().max(160).optional().nullable().or(z.literal('')),
  website: z.string().trim().max(160).optional().nullable(),
  cr_number: z.string().trim().max(60).optional().nullable(),
  vat_number: z.string().trim().max(60).optional().nullable(),
  main_office_address: z.string().trim().max(300).optional().nullable(),
  form_code: z.string().trim().min(2).max(40).optional(),
  form_revision: z.string().trim().max(20).optional(),
  form_effective_date: z.string().trim().max(40).optional(),
  work_order_prefix: z.string().trim().min(1).max(16).optional(),
  work_order_next_seq: z.coerce.number().int().min(1).optional(),
  certificate_prefix: z.string().trim().min(1).max(20).optional(),
  certificate_next_seq: z.coerce.number().int().min(1).optional(),
  certificate_number_format: z.enum(['PREFIX-YYYY-SEQ', 'DTC/YY/XXXX', 'DTC YY MM XX']).optional(),
  default_coverage_factor: z.coerce.number().positive().max(10).optional(),
  default_guardband_percent: z.coerce.number().min(0).max(99).optional(),
  certificate_disclaimer: z.string().trim().max(1200).optional(),
  uncertainty_statement_template: z.string().trim().max(1200).optional(),
  decision_rule_default: z.string().trim().max(1200).optional(),
  certification_statement_template: z.string().trim().max(1200).optional(),
  stability_statement_template: z.string().trim().max(1000).optional(),
  public_verify_show_customer: z.boolean().optional(),
  default_signatory_name: z.string().trim().max(120).optional().nullable(),
  default_signatory_title: z.string().trim().max(120).optional().nullable(),
});

labWorkflowRouter.get(
  '/lab-settings',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const { data, error } = await req.supabaseClient!
      .from('lab_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to load lab settings.', code: error.code });
      return;
    }

    res.json({ settings: data });
  }
);

labWorkflowRouter.patch(
  '/lab-settings',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = labSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid laboratory settings payload.', details: parsed.error.flatten() });
      return;
    }

    const updateData: Record<string, unknown> = {
      ...parsed.data,
      updated_by: req.userProfile!.id,
    };
    if (updateData.email === '') updateData.email = null;

    const { data, error } = await req.supabaseClient!
      .from('lab_settings')
      .upsert({ id: 1, ...updateData })
      .select('*')
      .single();

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to update lab settings.', code: error.code });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'lab_settings.updated',
      entityType: 'lab_settings',
      metadata: { fields: Object.keys(parsed.data) },
    });

    res.json({ settings: data });
  }
);

labWorkflowRouter.post(
  '/numbers/next',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = z.object({ kind: z.enum(['work_order', 'certificate']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Specify kind as work_order or certificate.' });
      return;
    }

    const { data, error } = await req.supabaseClient!.rpc('next_lab_number', {
      p_kind: parsed.data.kind,
    });

    if (error || !data) {
      res.status(500).json({
        error: error?.message || 'Unable to allocate next reference number. Confirm migration 20261223000001 is applied.',
        code: error?.code,
      });
      return;
    }

    res.json({ number: data });
  }
);

// ----------------------------------------------------------------------------
// 2. CALIBRATION EXECUTION WORKSPACE
// ----------------------------------------------------------------------------
labWorkflowRouter.get(
  '/work-orders/:id/workspace',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid work order id.' });
      return;
    }

    const client = req.supabaseClient!;
    const [woRes, fnRes, measRes, linkRes, uncRes, attRes, qaRes, certRes, settingsRes] =
      await Promise.all([
        client
          .from('work_orders')
          .select(
            `
            *,
            customer:customers(name, address, city, contact_person, phone, email),
            instrument:instruments(*),
            assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name, email)
          `
          )
          .eq('id', idCheck.data)
          .single(),
        client
          .from('calibration_functions')
          .select('*')
          .eq('work_order_id', idCheck.data)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        client
          .from('calibration_measurements')
          .select('*, reference_standard:reference_standards(name, asset_tag)')
          .eq('work_order_id', idCheck.data)
          .order('point_index', { ascending: true })
          .order('recorded_at', { ascending: true }),
        client
          .from('work_order_reference_standards')
          .select('*, reference_standard:reference_standards(*)')
          .eq('work_order_id', idCheck.data)
          .order('linked_at', { ascending: true }),
        client
          .from('calibration_uncertainty_budgets')
          .select('*')
          .eq('work_order_id', idCheck.data)
          .order('created_at', { ascending: true }),
        client
          .from('calibration_attachments')
          .select('*')
          .eq('work_order_id', idCheck.data)
          .order('created_at', { ascending: false }),
        client
          .from('qa_reviews')
          .select('*, reviewer:profiles(full_name, email)')
          .eq('work_order_id', idCheck.data)
          .order('reviewed_at', { ascending: false }),
        client
          .from('certificates')
          .select('id, document_reference, revision_number, status, issued_at, calibration_date, due_date, revoked_at, verification_code_hint')
          .eq('work_order_id', idCheck.data)
          .order('created_at', { ascending: false }),
        client.from('lab_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

    if (woRes.error || !woRes.data) {
      res.status(404).json({ error: woRes.error?.message || 'Work order not found.' });
      return;
    }

    const k = Number(woRes.data.coverage_factor_k ?? settingsRes.data?.default_coverage_factor ?? 2);
    const uncertaintySummary = calculateUncertaintyBudget(
      (uncRes.data || []).map((row) => ({
        id: row.id,
        source_name: row.source_name,
        uncertainty_type: row.uncertainty_type,
        distribution: row.distribution,
        half_width_value: Number(row.half_width_value),
        divisor: Number(row.divisor),
        sensitivity_coeff: Number(row.sensitivity_coeff),
        degrees_of_freedom: row.degrees_of_freedom !== null ? Number(row.degrees_of_freedom) : null,
      })),
      k
    );

    res.json({
      workOrder: woRes.data,
      functions: fnRes.data || [],
      measurements: measRes.data || [],
      linkedStandards: linkRes.data || [],
      uncertaintyContributors: uncRes.data || [],
      uncertaintySummary,
      attachments: attRes.data || [],
      qaReviews: qaRes.data || [],
      certificates: certRes.data || [],
      labSettings: settingsRes.data || null,
    });
  }
);

const workspaceUpdateSchema = z.object({
  received_at: z.string().optional().nullable().or(z.literal('')),
  received_condition: z.string().trim().max(400).optional().nullable(),
  procedure_reference: z.string().trim().max(160).optional().nullable(),
  calibration_date: z.string().date().optional().nullable().or(z.literal('')),
  due_date: z.string().date().optional().nullable().or(z.literal('')),
  environmental_temp_c: z.coerce.number().min(-100).max(200).optional().nullable(),
  environmental_rh_pct: z.coerce.number().min(0).max(100).optional().nullable(),
  environmental_pressure_hpa: z.coerce.number().min(100).max(1500).optional().nullable(),
  environmental_notes: z.string().trim().max(500).optional().nullable(),
  adjustment_performed: z.boolean().optional(),
  adjustment_notes: z.string().trim().max(1000).optional().nullable(),
  technician_notes: z.string().trim().max(2000).optional().nullable(),
  coverage_factor_k: z.coerce.number().positive().max(10).optional(),
  status: z.enum(['draft', 'scheduled', 'in_progress']).optional(),
});

labWorkflowRouter.patch(
  '/work-orders/:id/workspace',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = workspaceUpdateSchema.safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid workspace update payload.', details: parsed.error?.flatten() });
      return;
    }

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (updateData.received_at === '') updateData.received_at = null;
    if (updateData.calibration_date === '') updateData.calibration_date = null;
    if (updateData.due_date === '') updateData.due_date = null;
    if (parsed.data.received_at) {
      updateData.received_by = req.userProfile!.id;
    }

    const { data, error } = await req.supabaseClient!
      .from('work_orders')
      .update(updateData)
      .eq('id', idCheck.data)
      .select('*')
      .single();

    if (error || !data) {
      const isAdminOrMgr = req.userProfile!.role === 'Admin' || req.userProfile!.role === 'Manager';
      res.status(isAdminOrMgr ? (error ? 500 : 404) : 403).json({
        error: isAdminOrMgr
          ? error?.message || 'Work order not found or update denied.'
          : 'Unable to update workspace metadata. Confirm this work order is assigned to you.',
        code: error?.code,
      });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'work_order.workspace_saved',
      entityType: 'work_orders',
      entityId: data.id,
      metadata: { fields: Object.keys(parsed.data) },
    });

    res.json({ workOrder: data });
  }
);

// ----------------------------------------------------------------------------
// 3. CALIBRATION FUNCTIONS (MULTI-FUNCTION GROUPING)
// ----------------------------------------------------------------------------
const functionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  unit: z.string().trim().max(32).default(''),
  range_min: z.coerce.number().optional().nullable(),
  range_max: z.coerce.number().optional().nullable(),
  full_scale_value: z.coerce.number().optional().nullable(),
  tolerance_mode: z.enum(['none', 'absolute', 'percent_reading', 'percent_fs', 'explicit_range']).default('none'),
  tolerance_value: z.coerce.number().optional().nullable(),
  tolerance_percent: z.coerce.number().optional().nullable(),
  guardband_percent: z.coerce.number().min(0).max(99).default(0),
  sort_order: z.coerce.number().int().min(0).default(0),
  notes: z.string().trim().max(500).optional().nullable(),
});

labWorkflowRouter.post(
  '/work-orders/:id/functions',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = functionSchema.safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid calibration function payload.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('calibration_functions')
      .insert({ ...parsed.data, work_order_id: idCheck.data })
      .select('*')
      .single();

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to add calibration function.', code: error.code });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'calibration_function.created',
      entityType: 'calibration_functions',
      entityId: data.id,
      metadata: { work_order_id: idCheck.data, name: data.name },
    });

    res.status(201).json({ fn: data });
  }
);

labWorkflowRouter.patch(
  '/functions/:id',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = functionSchema.partial().safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid function update payload.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('calibration_functions')
      .update(parsed.data)
      .eq('id', idCheck.data)
      .select('*')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({ error: error?.message || 'Function not found.', code: error?.code });
      return;
    }

    res.json({ fn: data });
  }
);

labWorkflowRouter.delete(
  '/functions/:id',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid function id.' });
      return;
    }

    const { data, error } = await req.supabaseClient!
      .from('calibration_functions')
      .delete()
      .eq('id', idCheck.data)
      .select('id, work_order_id')
      .single();

    if (error || !data) {
      res.status(error ? 500 : 404).json({ error: error?.message || 'Function not found.', code: error?.code });
      return;
    }

    res.json({ deleted: true, id: data.id });
  }
);

// ----------------------------------------------------------------------------
// 4. BATCH MEASUREMENTS SAVE WITH SERVER-SIDE CALCULATION ENGINE
// ----------------------------------------------------------------------------
const batchMeasurementItemSchema = z.object({
  id: z.string().uuid().optional(),
  function_id: z.string().uuid().optional().nullable(),
  point_index: z.coerce.number().int().min(0).default(0),
  direction: z.enum(['single', 'up', 'down']).default('single'),
  parameter_name: z.string().trim().min(1).max(120),
  unit: z.string().trim().max(40).default(''),
  nominal_value: z.string().trim().max(60).optional().nullable(),
  reference_value: z.string().trim().max(60).optional().nullable(),
  as_found_indicated: z.string().trim().max(60).optional().nullable(),
  as_left_indicated: z.string().trim().max(60).optional().nullable(),
  lower_limit: z.coerce.number().optional().nullable(),
  upper_limit: z.coerce.number().optional().nullable(),
  expanded_uncertainty: z.coerce.number().optional().nullable(),
  coverage_factor: z.coerce.number().positive().max(10).optional().nullable(),
  reference_standard_id: z.string().uuid().optional().nullable().or(z.literal('')),
  notes: z.string().trim().max(500).optional().nullable(),
});

labWorkflowRouter.put(
  '/work-orders/:id/measurements/batch',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = z
      .object({
        function_id: z.string().uuid().optional().nullable(),
        points: z.array(batchMeasurementItemSchema).max(500),
      })
      .safeParse(req.body);

    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid measurement batch payload.', details: parsed.error?.flatten() });
      return;
    }

    const client = req.supabaseClient!;
    const workOrderId = idCheck.data;

    // Fetch function tolerance spec(s) from database so calculations are server-authoritative
    const { data: functions } = await client
      .from('calibration_functions')
      .select('*')
      .eq('work_order_id', workOrderId);

    const fnMap = new Map<string, Record<string, unknown>>();
    for (const fn of functions || []) {
      fnMap.set(fn.id as string, fn as Record<string, unknown>);
    }

    const rowsToInsertOrUpdate = parsed.data.points.map((pt, idx) => {
      const fn = pt.function_id ? fnMap.get(pt.function_id) : parsed.data.function_id ? fnMap.get(parsed.data.function_id) : undefined;
      const mode = ((fn?.tolerance_mode as ToleranceMode) || (pt.lower_limit !== null && pt.lower_limit !== undefined && pt.upper_limit !== null && pt.upper_limit !== undefined ? 'explicit_range' : 'none')) as ToleranceMode;

      const calc = calculatePointMetrics({
        nominal: pt.nominal_value,
        reference: pt.reference_value,
        asFound: pt.as_found_indicated,
        asLeft: pt.as_left_indicated,
        tolerance: {
          mode,
          toleranceValue: fn?.tolerance_value !== null && fn?.tolerance_value !== undefined ? Number(fn.tolerance_value) : null,
          tolerancePercent: fn?.tolerance_percent !== null && fn?.tolerance_percent !== undefined ? Number(fn.tolerance_percent) : null,
          fullScaleValue: fn?.full_scale_value !== null && fn?.full_scale_value !== undefined ? Number(fn.full_scale_value) : null,
          explicitLower: pt.lower_limit ?? null,
          explicitUpper: pt.upper_limit ?? null,
          guardbandPercent: fn?.guardband_percent !== null && fn?.guardband_percent !== undefined ? Number(fn.guardband_percent) : 0,
        },
      });

      return {
        ...(pt.id ? { id: pt.id } : {}),
        work_order_id: workOrderId,
        function_id: pt.function_id ?? parsed.data.function_id ?? null,
        point_index: pt.point_index ?? idx,
        direction: pt.direction,
        parameter_name: pt.parameter_name,
        unit: pt.unit || String(fn?.unit || ''),
        nominal_value: pt.nominal_value || null,
        reference_value: pt.reference_value || null,
        indicated_value: pt.as_left_indicated || pt.as_found_indicated || null,
        as_found_indicated: pt.as_found_indicated || null,
        as_left_indicated: pt.as_left_indicated || null,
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
        expanded_uncertainty: pt.expanded_uncertainty ?? null,
        coverage_factor: pt.coverage_factor ?? null,
        reference_standard_id: pt.reference_standard_id || null,
        notes: pt.notes || null,
        recorded_by: req.userProfile!.id,
      };
    });

    const toUpdate = rowsToInsertOrUpdate.filter((r) => 'id' in r && r.id);
    const toInsert = rowsToInsertOrUpdate.filter((r) => !('id' in r) || !r.id);

    for (const row of toUpdate) {
      const { id, ...fields } = row as Record<string, unknown> & { id: string };
      const { error } = await client
        .from('calibration_measurements')
        .update(fields)
        .eq('id', id)
        .eq('work_order_id', workOrderId);
      if (error) {
        const isAdminOrMgr = req.userProfile!.role === 'Admin' || req.userProfile!.role === 'Manager';
        res.status(isAdminOrMgr ? 500 : 403).json({
          error: isAdminOrMgr
            ? error.message || 'Failed to update measurement point.'
            : 'Unable to update measurement point. Confirm this work order is assigned to you and still in progress.',
          code: error.code,
        });
        return;
      }
    }

    if (toInsert.length > 0) {
      const { error } = await client.from('calibration_measurements').insert(toInsert);
      if (error) {
        const isAdminOrMgr = req.userProfile!.role === 'Admin' || req.userProfile!.role === 'Manager';
        res.status(isAdminOrMgr ? 500 : 403).json({
          error: isAdminOrMgr
            ? error.message || 'Failed to insert measurement points.'
            : 'Unable to save measurement points. Confirm this work order is assigned to you and still in progress.',
          code: error.code,
        });
        return;
      }
    }

    // Recompute work order as-found and as-left rollups from ALL persisted measurements
    const { data: allMeas, error: fetchErr } = await client
      .from('calibration_measurements')
      .select('*, reference_standard:reference_standards(name, asset_tag)')
      .eq('work_order_id', workOrderId)
      .order('point_index', { ascending: true })
      .order('recorded_at', { ascending: true });

    if (fetchErr) {
      res.status(500).json({ error: fetchErr.message || 'Saved points, failed to reload summary.' });
      return;
    }

    const asFoundSummary = summarizeAcceptance(
      (allMeas || []).map((m) => (m.pass_fail_as_found || 'unrated') as 'unrated' | 'pass' | 'fail' | 'marginal')
    );
    const asLeftSummary = summarizeAcceptance(
      (allMeas || []).map((m) => (m.pass_fail_as_left || 'unrated') as 'unrated' | 'pass' | 'fail' | 'marginal')
    );

    const { error: rollupErr } = await client
      .from('work_orders')
      .update({ as_found_status: asFoundSummary, as_left_status: asLeftSummary })
      .eq('id', workOrderId);

    if (rollupErr) {
      res.status(500).json({
        error: rollupErr.message || 'Saved points, but failed to update work order status summary.',
        code: rollupErr.code,
      });
      return;
    }

    if ((allMeas || []).length > 0) {
      await client
        .from('work_orders')
        .update({ status: 'in_progress' })
        .eq('id', workOrderId)
        .in('status', ['draft', 'scheduled']);
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'measurements.batch_saved',
      entityType: 'work_orders',
      entityId: workOrderId,
      metadata: { point_count: rowsToInsertOrUpdate.length, as_found_status: asFoundSummary, as_left_status: asLeftSummary },
    });

    res.json({
      measurements: allMeas || [],
      asFoundStatus: asFoundSummary,
      asLeftStatus: asLeftSummary,
    });
  }
);

// ----------------------------------------------------------------------------
// 5. WORK ORDER <-> REFERENCE STANDARDS TRACEABILITY LINKS
// ----------------------------------------------------------------------------
labWorkflowRouter.post(
  '/work-orders/:id/reference-standards',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = z.object({ reference_standard_id: z.string().uuid() }).safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Valid work order and reference standard IDs required.' });
      return;
    }

    const client = req.supabaseClient!;
    const { data: std, error: stdErr } = await client
      .from('reference_standards')
      .select('id, certificate_number, next_due_date, traceability_source')
      .eq('id', parsed.data.reference_standard_id)
      .single();

    if (stdErr || !std) {
      res.status(404).json({ error: 'Reference standard not found.' });
      return;
    }

    const { data, error } = await client
      .from('work_order_reference_standards')
      .upsert({
        work_order_id: idCheck.data,
        reference_standard_id: std.id,
        certificate_number_snapshot: std.certificate_number || null,
        due_date_snapshot: std.next_due_date || null,
        traceability_snapshot: std.traceability_source || null,
        linked_by: req.userProfile!.id,
      })
      .select('*, reference_standard:reference_standards(*)')
      .single();

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to link reference standard.', code: error.code });
      return;
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'work_order.reference_standard_linked',
      entityType: 'work_orders',
      entityId: idCheck.data,
      metadata: { reference_standard_id: std.id },
    });

    res.status(201).json({ link: data });
  }
);

labWorkflowRouter.delete(
  '/work-orders/:id/reference-standards/:standardId',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const woId = uuidParam.safeParse(req.params.id);
    const stdId = uuidParam.safeParse(req.params.standardId);
    if (!woId.success || !stdId.success) {
      res.status(400).json({ error: 'Invalid identifiers.' });
      return;
    }

    const { error } = await req.supabaseClient!
      .from('work_order_reference_standards')
      .delete()
      .eq('work_order_id', woId.data)
      .eq('reference_standard_id', stdId.data);

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to unlink standard.' });
      return;
    }

    res.json({ deleted: true });
  }
);

// ----------------------------------------------------------------------------
// 6. UNCERTAINTY BUDGET (GUM TYPE A / B)
// ----------------------------------------------------------------------------
const uncertaintyCreateSchema = z.object({
  function_id: z.string().uuid().optional().nullable(),
  source_name: z.string().trim().min(1).max(160),
  uncertainty_type: z.enum(['A', 'B']).default('B'),
  distribution: z.enum(['normal', 'rectangular', 'triangular', 'u_shaped', 'custom']).default('rectangular'),
  half_width_value: z.coerce.number().min(0),
  divisor: z.coerce.number().positive().optional().nullable(),
  sensitivity_coeff: z.coerce.number().default(1),
  degrees_of_freedom: z.coerce.number().positive().optional().nullable(),
  unit: z.string().trim().max(32).default(''),
  notes: z.string().trim().max(400).optional().nullable(),
});

labWorkflowRouter.post(
  '/work-orders/:id/uncertainty',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = uncertaintyCreateSchema.safeParse(req.body);
    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid uncertainty contributor payload.', details: parsed.error?.flatten() });
      return;
    }

    const singleCalc = calculateUncertaintyBudget([
      {
        source_name: parsed.data.source_name,
        uncertainty_type: parsed.data.uncertainty_type,
        distribution: parsed.data.distribution as UncertaintyDistribution,
        half_width_value: parsed.data.half_width_value,
        divisor: parsed.data.divisor ?? undefined,
        sensitivity_coeff: parsed.data.sensitivity_coeff,
        degrees_of_freedom: parsed.data.degrees_of_freedom ?? null,
      },
    ]);
    const comp = singleCalc.contributors[0];

    const { data, error } = await req.supabaseClient!
      .from('calibration_uncertainty_budgets')
      .insert({
        work_order_id: idCheck.data,
        function_id: parsed.data.function_id || null,
        source_name: parsed.data.source_name,
        uncertainty_type: parsed.data.uncertainty_type,
        distribution: parsed.data.distribution,
        half_width_value: parsed.data.half_width_value,
        divisor: comp.divisor,
        sensitivity_coeff: comp.sensitivity_coeff,
        degrees_of_freedom: parsed.data.degrees_of_freedom ?? null,
        unit: parsed.data.unit,
        standard_uncertainty: comp.standard_uncertainty,
        contribution_sq: comp.contribution_sq,
        notes: parsed.data.notes || null,
        created_by: req.userProfile!.id,
      })
      .select('*')
      .single();

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to add uncertainty contributor.', code: error.code });
      return;
    }

    await recordAuditLog(req.supabaseClient!, {
      actorId: req.userProfile!.id,
      action: 'uncertainty_contributor.created',
      entityType: 'calibration_uncertainty_budgets',
      entityId: data.id,
      metadata: { work_order_id: idCheck.data, source_name: data.source_name },
    });

    res.status(201).json({ contributor: data });
  }
);

labWorkflowRouter.delete(
  '/uncertainty/:id',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid contributor id.' });
      return;
    }

    const { error } = await req.supabaseClient!
      .from('calibration_uncertainty_budgets')
      .delete()
      .eq('id', idCheck.data);

    if (error) {
      res.status(500).json({ error: error.message || 'Failed to delete uncertainty contributor.' });
      return;
    }

    res.json({ deleted: true, id: idCheck.data });
  }
);

// ----------------------------------------------------------------------------
// 7. ATTACHMENTS (PRIVATE SUPABASE STORAGE BUCKET)
// ----------------------------------------------------------------------------
const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/csv',
  'text/plain',
]);

labWorkflowRouter.post(
  '/work-orders/:id/attachments',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    const parsed = z
      .object({
        file_name: z.string().trim().min(1).max(160),
        mime_type: z.string().trim().min(3).max(80),
        category: z.string().trim().max(40).default('evidence'),
        content_base64: z.string().min(4),
      })
      .safeParse(req.body);

    if (!idCheck.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid attachment payload.' });
      return;
    }
    if (!ALLOWED_MIME.has(parsed.data.mime_type)) {
      res.status(400).json({ error: 'Only PDF, PNG, JPEG, CSV, or TXT attachments are permitted.' });
      return;
    }

    const buffer = Buffer.from(parsed.data.content_base64, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Attachment must be between 1 byte and 5 MB.' });
      return;
    }

    const safeExt = parsed.data.file_name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-40);
    const storagePath = `attachments/${idCheck.data}/${crypto.randomUUID()}-${safeExt}`;
    const client = req.supabaseClient!;

    const { error: uploadErr } = await client.storage
      .from('calibration-documents')
      .upload(storagePath, buffer, { contentType: parsed.data.mime_type, upsert: false });

    if (uploadErr) {
      res.status(500).json({ error: `Failed to store attachment: ${uploadErr.message}` });
      return;
    }

    const { data, error } = await client
      .from('calibration_attachments')
      .insert({
        work_order_id: idCheck.data,
        file_name: parsed.data.file_name,
        mime_type: parsed.data.mime_type,
        file_size_bytes: buffer.length,
        storage_bucket: 'calibration-documents',
        storage_path: storagePath,
        category: parsed.data.category,
        uploaded_by: req.userProfile!.id,
      })
      .select('*')
      .single();

    if (error) {
      res.status(500).json({ error: error.message || 'File uploaded, metadata save failed.' });
      return;
    }

    await recordAuditLog(client, {
      actorId: req.userProfile!.id,
      action: 'attachment.uploaded',
      entityType: 'calibration_attachments',
      entityId: data.id,
      metadata: { work_order_id: idCheck.data, file_name: data.file_name },
    });

    res.status(201).json({ attachment: data });
  }
);

labWorkflowRouter.get(
  '/attachments/:id/download',
  requireAuth,
  requireRole(['Admin', 'Manager', 'Technician', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid attachment id.' });
      return;
    }

    const client = req.supabaseClient!;
    const { data: att, error } = await client
      .from('calibration_attachments')
      .select('id, file_name, mime_type, storage_bucket, storage_path')
      .eq('id', idCheck.data)
      .single();

    if (error || !att) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }

    const { data: blob, error: dlErr } = await client.storage
      .from(att.storage_bucket)
      .download(att.storage_path);

    if (dlErr || !blob) {
      res.status(500).json({ error: 'Failed to download attachment.' });
      return;
    }

    const safeName = att.file_name.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', att.mime_type);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(Buffer.from(await blob.arrayBuffer()));
  }
);

labWorkflowRouter.delete(
  '/attachments/:id',
  requireAuth,
  requireRole(['Admin', 'Manager']),
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid attachment id.' });
      return;
    }

    const client = req.supabaseClient!;
    const { data: att, error } = await client
      .from('calibration_attachments')
      .delete()
      .eq('id', idCheck.data)
      .select('id, storage_bucket, storage_path')
      .single();

    if (error || !att) {
      res.status(error ? 500 : 404).json({ error: error?.message || 'Attachment not found.' });
      return;
    }

    await client.storage.from(att.storage_bucket).remove([att.storage_path]);
    res.json({ deleted: true, id: att.id });
  }
);

// ----------------------------------------------------------------------------
// 8. INSTRUMENT FULL CALIBRATION HISTORY
// ----------------------------------------------------------------------------
labWorkflowRouter.get(
  '/instruments/:id/history',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const idCheck = uuidParam.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid instrument id.' });
      return;
    }

    const client = req.supabaseClient!;
    const [instRes, woRes, certRes, ootRes] = await Promise.all([
      client.from('instruments').select('*, customer:customers(name)').eq('id', idCheck.data).single(),
      client
        .from('work_orders')
        .select('id, reference_code, status, priority, scheduled_date, calibration_date, due_date, completed_at, as_found_status, as_left_status, adjustment_performed, assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)')
        .eq('instrument_id', idCheck.data)
        .order('created_at', { ascending: false }),
      client
        .from('certificates')
        .select('id, document_reference, revision_number, status, issued_at, calibration_date, due_date, revoked_at, verification_code_hint')
        .eq('instrument_id', idCheck.data)
        .order('created_at', { ascending: false }),
      client
        .from('oot_events')
        .select('id, description, severity, status, root_cause, corrective_action, created_at, resolved_at')
        .eq('instrument_id', idCheck.data)
        .order('created_at', { ascending: false }),
    ]);

    if (instRes.error || !instRes.data) {
      res.status(404).json({ error: instRes.error?.message || 'Instrument not found.' });
      return;
    }

    res.json({
      instrument: instRes.data,
      workOrders: woRes.data || [],
      certificates: certRes.data || [],
      ootEvents: ootRes.data || [],
    });
  }
);

// ----------------------------------------------------------------------------
// 9. REPORTS ANALYTICS & CSV EXPORTS
// ----------------------------------------------------------------------------
labWorkflowRouter.get(
  '/reports/analytics',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const client = req.supabaseClient!;
    const [instRes, woRes, certRes, ootRes, stdRes] = await Promise.all([
      client.from('instruments').select('id, status, next_due_date, category'),
      client.from('work_orders').select('id, status, priority, as_found_status, as_left_status, created_at, completed_at, assigned_technician_id'),
      client.from('certificates').select('id, status, issued_at'),
      client.from('oot_events').select('id, status, severity'),
      client.from('reference_standards').select('id, status, next_due_date'),
    ]);

    const firstErr = instRes.error || woRes.error || certRes.error || ootRes.error || stdRes.error;
    if (firstErr) {
      res.status(500).json({ error: firstErr.message || 'Failed to compute analytics.', code: firstErr.code });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const in30 = calculateNextDueDate(today, 1) || today;
    const in90 = calculateNextDueDate(today, 3) || today;

    let overdue = 0;
    let due30 = 0;
    let due90 = 0;
    let inCompliance = 0;
    let unscheduled = 0;
    for (const i of instRes.data || []) {
      if (i.status === 'retired') continue;
      if (!i.next_due_date) {
        unscheduled += 1;
      } else if (i.next_due_date < today) {
        overdue += 1;
      } else if (i.next_due_date <= in30) {
        due30 += 1;
      } else if (i.next_due_date <= in90) {
        due90 += 1;
      } else {
        inCompliance += 1;
      }
    }

    const woStatusMap: Record<string, number> = {};
    let afFail = 0;
    let alPass = 0;
    for (const w of woRes.data || []) {
      woStatusMap[w.status] = (woStatusMap[w.status] || 0) + 1;
      if (w.as_found_status === 'fail') afFail += 1;
      if (w.as_left_status === 'pass') alPass += 1;
    }

    const certStatusMap: Record<string, number> = {};
    for (const c of certRes.data || []) {
      certStatusMap[c.status] = (certStatusMap[c.status] || 0) + 1;
    }

    const ootStatusMap: Record<string, number> = {};
    const ootSeverityMap: Record<string, number> = {};
    for (const o of ootRes.data || []) {
      ootStatusMap[o.status] = (ootStatusMap[o.status] || 0) + 1;
      if (o.severity) ootSeverityMap[o.severity] = (ootSeverityMap[o.severity] || 0) + 1;
    }

    const standardsDueSoon = (stdRes.data || []).filter(
      (s) => s.status !== 'retired' && s.next_due_date && s.next_due_date <= in30
    ).length;

    res.json({
      generatedAt: new Date().toISOString(),
      recall: { overdue, due30, due90, inCompliance, unscheduled },
      workOrderStatuses: Object.entries(woStatusMap).map(([status, count]) => ({ status, count })),
      certificateStatuses: Object.entries(certStatusMap).map(([status, count]) => ({ status, count })),
      ootStatuses: Object.entries(ootStatusMap).map(([status, count]) => ({ status, count })),
      ootSeverities: Object.entries(ootSeverityMap).map(([severity, count]) => ({ severity, count })),
      totals: {
        instruments: (instRes.data || []).length,
        workOrders: (woRes.data || []).length,
        certificates: (certRes.data || []).length,
        ootEvents: (ootRes.data || []).length,
        referenceStandards: (stdRes.data || []).length,
        standardsDueSoon,
        asFoundFailures: afFail,
        asLeftPasses: alPass,
      },
    });
  }
);

labWorkflowRouter.get(
  '/reports/export/:dataset',
  requireAuth,
  requireRole(['Admin', 'Manager', 'QA']),
  async (req: AuthenticatedRequest, res: Response) => {
    const dataset = req.params.dataset;
    const client = req.supabaseClient!;
    const stamp = new Date().toISOString().slice(0, 10);

    if (dataset === 'instruments') {
      const { data, error } = await client
        .from('instruments')
        .select('asset_tag, name, manufacturer, model, serial_number, category, measurement_range, accuracy_class, resolution, location, calibration_interval_months, last_calibration_date, next_due_date, status, customer:customers(name)')
        .order('name');
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      await recordAuditLog(client, { actorId: req.userProfile!.id, action: 'report.exported', entityType: 'instruments' });
      sendCsv(
        res,
        `dtc-instruments-${stamp}.csv`,
        ['Asset Tag', 'Name', 'Customer', 'Manufacturer', 'Model', 'Serial Number', 'Category', 'Range', 'Accuracy', 'Resolution', 'Location', 'Interval (mo)', 'Last Cal Date', 'Next Due Date', 'Status'],
        (data || []).map((r) => [
          r.asset_tag,
          r.name,
          (r.customer as { name?: string } | null)?.name,
          r.manufacturer,
          r.model,
          r.serial_number,
          r.category,
          r.measurement_range,
          r.accuracy_class,
          r.resolution,
          r.location,
          r.calibration_interval_months,
          r.last_calibration_date,
          r.next_due_date,
          r.status,
        ])
      );
      return;
    }

    if (dataset === 'work-orders') {
      const { data, error } = await client
        .from('work_orders')
        .select('reference_code, status, priority, scheduled_date, calibration_date, due_date, completed_at, as_found_status, as_left_status, adjustment_performed, customer:customers(name), instrument:instruments(name, asset_tag), assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)')
        .order('created_at', { ascending: false });
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      await recordAuditLog(client, { actorId: req.userProfile!.id, action: 'report.exported', entityType: 'work_orders' });
      sendCsv(
        res,
        `dtc-work-orders-${stamp}.csv`,
        ['Reference', 'Customer', 'Instrument', 'Asset Tag', 'Technician', 'Priority', 'Status', 'Scheduled Date', 'Cal Date', 'Due Date', 'As-Found', 'As-Left', 'Adjusted', 'Completed At'],
        (data || []).map((r) => [
          r.reference_code,
          (r.customer as { name?: string } | null)?.name,
          (r.instrument as { name?: string; asset_tag?: string | null } | null)?.name,
          (r.instrument as { name?: string; asset_tag?: string | null } | null)?.asset_tag,
          (r.assigned_technician as { full_name?: string } | null)?.full_name,
          r.priority,
          r.status,
          r.scheduled_date,
          r.calibration_date,
          r.due_date,
          r.as_found_status,
          r.as_left_status,
          r.adjustment_performed ? 'Yes' : 'No',
          r.completed_at,
        ])
      );
      return;
    }

    if (dataset === 'certificates') {
      const { data, error } = await client
        .from('certificates')
        .select('document_reference, revision_number, status, calibration_date, due_date, issued_at, revoked_at, revocation_reason, customer:customers(name), instrument:instruments(name, asset_tag), work_order:work_orders(reference_code)')
        .order('created_at', { ascending: false });
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      await recordAuditLog(client, { actorId: req.userProfile!.id, action: 'report.exported', entityType: 'certificates' });
      sendCsv(
        res,
        `dtc-certificates-${stamp}.csv`,
        ['Certificate No', 'Revision', 'Work Order', 'Customer', 'Instrument', 'Asset Tag', 'Status', 'Cal Date', 'Due Date', 'Issued At', 'Revoked At', 'Revocation Reason'],
        (data || []).map((r) => [
          r.document_reference,
          r.revision_number ?? 1,
          (r.work_order as { reference_code?: string | null } | null)?.reference_code,
          (r.customer as { name?: string } | null)?.name,
          (r.instrument as { name?: string; asset_tag?: string | null } | null)?.name,
          (r.instrument as { name?: string; asset_tag?: string | null } | null)?.asset_tag,
          r.status,
          r.calibration_date,
          r.due_date,
          r.issued_at,
          r.revoked_at,
          r.revocation_reason,
        ])
      );
      return;
    }

    if (dataset === 'reference-standards') {
      const { data, error } = await client
        .from('reference_standards')
        .select('asset_tag, name, manufacturer, model, serial_number, certificate_number, traceability_source, measurement_range, accuracy_spec, calibration_date, next_due_date, status')
        .order('name');
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      await recordAuditLog(client, { actorId: req.userProfile!.id, action: 'report.exported', entityType: 'reference_standards' });
      sendCsv(
        res,
        `dtc-reference-standards-${stamp}.csv`,
        ['Asset Tag', 'Name', 'Manufacturer', 'Model', 'Serial Number', 'Cert No', 'Traceability', 'Range', 'Accuracy', 'Cal Date', 'Next Due Date', 'Status'],
        (data || []).map((r) => [
          r.asset_tag,
          r.name,
          r.manufacturer,
          r.model,
          r.serial_number,
          r.certificate_number,
          r.traceability_source,
          r.measurement_range,
          r.accuracy_spec,
          r.calibration_date,
          r.next_due_date,
          r.status,
        ])
      );
      return;
    }

    if (dataset === 'oot-events') {
      const { data, error } = await client
        .from('oot_events')
        .select('severity, status, description, root_cause, corrective_action, preventive_action, due_date, created_at, resolved_at, instrument:instruments(name, asset_tag), work_order:work_orders(reference_code)')
        .order('created_at', { ascending: false });
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      await recordAuditLog(client, { actorId: req.userProfile!.id, action: 'report.exported', entityType: 'oot_events' });
      sendCsv(
        res,
        `dtc-oot-events-${stamp}.csv`,
        ['Severity', 'Status', 'Instrument', 'Asset Tag', 'Work Order', 'Description', 'Root Cause', 'Corrective Action', 'Preventive Action', 'Due Date', 'Created At', 'Resolved At'],
        (data || []).map((r) => [
          r.severity,
          r.status,
          (r.instrument as { name?: string; asset_tag?: string | null } | null)?.name,
          (r.instrument as { name?: string; asset_tag?: string | null } | null)?.asset_tag,
          (r.work_order as { reference_code?: string | null } | null)?.reference_code,
          r.description,
          r.root_cause,
          r.corrective_action,
          r.preventive_action,
          r.due_date,
          r.created_at,
          r.resolved_at,
        ])
      );
      return;
    }

    if (dataset === 'audit-logs') {
      const { data, error } = await client
        .from('audit_logs')
        .select('created_at, actor_id, action, entity_type, entity_id, metadata')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      await recordAuditLog(client, { actorId: req.userProfile!.id, action: 'report.exported', entityType: 'audit_logs' });
      sendCsv(
        res,
        `dtc-audit-logs-${stamp}.csv`,
        ['Timestamp', 'Actor ID', 'Action', 'Entity Type', 'Entity ID', 'Metadata'],
        (data || []).map((r) => [
          r.created_at,
          r.actor_id,
          r.action,
          r.entity_type,
          r.entity_id,
          JSON.stringify(r.metadata || {}),
        ])
      );
      return;
    }

    res.status(400).json({ error: `Unsupported export dataset: ${dataset}` });
  }
);
