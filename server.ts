import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { getServerSupabaseConfig } from './server/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from './server/middleware/auth.ts';
import { operationsRouter } from './server/routes/operations.ts';
import { labWorkflowRouter } from './server/routes/labWorkflow.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // Strict origin allowlist CORS (never wildcard on authenticated routes)
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Public non-sensitive configuration readiness endpoint
  app.get('/api/config/status', (_req: Request, res: Response) => {
    const config = getServerSupabaseConfig();
    res.json({
      supabaseConfigured: config.isConfigured,
      hasServiceRole: config.hasServiceRole,
      environment: IS_PRODUCTION ? 'production' : 'development',
    });
  });

  // Authenticated profile endpoint
  app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ profile: req.userProfile });
  });

  // Helper to surface real Supabase/PostgREST error metadata cleanly as strings
  const sendSupabaseError = (
    res: Response,
    fallbackMessage: string,
    err: { message?: string; code?: string; details?: string | null; hint?: string | null }
  ) => {
    const message = typeof err.message === 'string' && err.message.trim() ? err.message : fallbackMessage;
    res.status(500).json({
      error: message,
      code: typeof err.code === 'string' ? err.code : undefined,
      details: typeof err.details === 'string' && err.details.trim() ? err.details : undefined,
      hint: typeof err.hint === 'string' && err.hint.trim() ? err.hint : undefined,
    });
  };

  // Dashboard summary metrics (RLS-enforced via user-scoped client)
  app.get('/api/dashboard/summary', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const querySchema = z.object({
      dueWindowDays: z.coerce.number().int().min(1).max(365).default(30),
    });
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid query parameters.' });
      return;
    }

    try {
      const client = req.supabaseClient!;
      const { data, error } = await client.rpc('get_dashboard_summary', {
        p_due_window_days: parsed.data.dueWindowDays,
      });

      if (error) {
        if (error.code === 'PGRST202') {
          const today = new Date().toISOString().slice(0, 10);
          const dueEnd = new Date(Date.now() + parsed.data.dueWindowDays * 86400000)
            .toISOString()
            .slice(0, 10);
          const [totalInst, activeWo, completedWo, upcomingInst, overdueInst, pendingQa] =
            await Promise.all([
              client.from('instruments').select('id', { count: 'exact' }).neq('status', 'retired').limit(0),
              client
                .from('work_orders')
                .select('id', { count: 'exact' })
                .in('status', ['draft', 'scheduled', 'in_progress', 'pending_qa'])
                .limit(0),
              client.from('work_orders').select('id', { count: 'exact' }).eq('status', 'completed').limit(0),
              client
                .from('instruments')
                .select('id', { count: 'exact' })
                .neq('status', 'retired')
                .gte('next_due_date', today)
                .lte('next_due_date', dueEnd)
                .limit(0),
              client
                .from('instruments')
                .select('id', { count: 'exact' })
                .neq('status', 'retired')
                .lt('next_due_date', today)
                .limit(0),
              client.from('work_orders').select('id', { count: 'exact' }).eq('status', 'pending_qa').limit(0),
            ]);
          const firstErr =
            totalInst.error ||
            activeWo.error ||
            completedWo.error ||
            upcomingInst.error ||
            overdueInst.error ||
            pendingQa.error;
          if (firstErr) {
            sendSupabaseError(res, 'Failed to retrieve dashboard summary metrics.', firstErr);
            return;
          }
          res.json({
            summary: {
              total_instruments: totalInst.count ?? 0,
              active_work_orders: activeWo.count ?? 0,
              completed_calibrations: completedWo.count ?? 0,
              upcoming_due: upcomingInst.count ?? 0,
              overdue_instruments: overdueInst.count ?? 0,
              pending_qa_approvals: pendingQa.count ?? 0,
            },
          });
          return;
        }
        console.error('Dashboard summary RPC error:', error.code, error.message);
        sendSupabaseError(res, 'Failed to retrieve dashboard summary metrics.', error);
        return;
      }

      const safeSummary = {
        total_instruments: Number((data as Record<string, unknown> | null)?.total_instruments ?? 0),
        active_work_orders: Number((data as Record<string, unknown> | null)?.active_work_orders ?? 0),
        completed_calibrations: Number((data as Record<string, unknown> | null)?.completed_calibrations ?? 0),
        upcoming_due: Number((data as Record<string, unknown> | null)?.upcoming_due ?? 0),
        overdue_instruments: Number((data as Record<string, unknown> | null)?.overdue_instruments ?? 0),
        pending_qa_approvals: Number((data as Record<string, unknown> | null)?.pending_qa_approvals ?? 0),
      };

      res.json({ summary: safeSummary });
    } catch (err) {
      console.error('Dashboard summary failure:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected error while loading dashboard summary.',
      });
    }
  });

  // Monthly calibration activity chart series aggregated from real work_orders rows
  app.get('/api/dashboard/activity', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const querySchema = z.object({
      months: z.coerce.number().int().min(3).max(24).default(6),
    });
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid months parameter.' });
      return;
    }

    try {
      const client = req.supabaseClient!;
      const now = new Date();
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (parsed.data.months - 1), 1));

      const { data, error } = await client
        .from('work_orders')
        .select('id, status, scheduled_date, completed_at, created_at')
        .gte('created_at', start.toISOString())
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Dashboard activity query error:', error.code, error.message);
        sendSupabaseError(res, 'Failed to retrieve calibration activity.', error);
        return;
      }

      const buckets = new Map<string, { month: string; scheduled: number; completed: number }>();
      for (let i = 0; i < parsed.data.months; i++) {
        const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
        const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
        buckets.set(key, { month: label, scheduled: 0, completed: 0 });
      }

      for (const row of data || []) {
        const refDate = row.created_at ? new Date(row.created_at) : null;
        if (refDate) {
          const key = `${refDate.getUTCFullYear()}-${String(refDate.getUTCMonth() + 1).padStart(2, '0')}`;
          const bucket = buckets.get(key);
          if (bucket) {
            bucket.scheduled += 1;
          }
        }
        if (row.status === 'completed' && row.completed_at) {
          const compDate = new Date(row.completed_at);
          const compKey = `${compDate.getUTCFullYear()}-${String(compDate.getUTCMonth() + 1).padStart(2, '0')}`;
          const compBucket = buckets.get(compKey);
          if (compBucket) {
            compBucket.completed += 1;
          }
        }
      }

      res.json({ activity: Array.from(buckets.values()) });
    } catch (err) {
      console.error('Dashboard activity failure:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected error while loading calibration activity.',
      });
    }
  });

  // Recent work orders scoped by caller RLS
  app.get('/api/work-orders/recent', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const querySchema = z.object({
      limit: z.coerce.number().int().min(1).max(50).default(8),
    });
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid limit parameter.' });
      return;
    }

    try {
      const client = req.supabaseClient!;
      const { data, error } = await client
        .from('work_orders')
        .select(
          `
          id,
          reference_code,
          status,
          priority,
          scheduled_date,
          due_date,
          created_at,
          customer:customers(name),
          instrument:instruments(name, asset_tag),
          assigned_technician:profiles!work_orders_assigned_technician_id_fkey(full_name)
        `
        )
        .order('created_at', { ascending: false })
        .limit(parsed.data.limit);

      if (error) {
        console.error('Recent work orders query error:', error.code, error.message);
        sendSupabaseError(res, 'Failed to load recent work orders.', error);
        return;
      }

      res.json({ workOrders: data || [] });
    } catch (err) {
      console.error('Recent work orders failure:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected error while loading work orders.',
      });
    }
  });

  // Notifications for the authenticated user
  app.get('/api/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const client = req.supabaseClient!;
      const { data, error } = await client
        .from('notifications')
        .select('id, title, message, category, is_read, created_at')
        .eq('recipient_id', req.userProfile!.id)
        .order('created_at', { ascending: false })
        .limit(15);

      if (error) {
        console.error('Notifications query error:', error.code, error.message);
        sendSupabaseError(res, 'Failed to load notifications.', error);
        return;
      }

      res.json({ notifications: data || [] });
    } catch (err) {
      console.error('Notifications failure:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected error while loading notifications.',
      });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const idSchema = z.string().uuid();
    const parsedId = idSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ error: 'Invalid notification identifier.' });
      return;
    }

    try {
      const client = req.supabaseClient!;
      const { data, error } = await client
        .from('notifications')
        .update({ is_read: true })
        .eq('id', parsedId.data)
        .eq('recipient_id', req.userProfile!.id)
        .select('id, is_read')
        .single();

      if (error || !data) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }

      res.json({ notification: data });
    } catch (err) {
      console.error('Notification update failure:', err);
      res.status(500).json({ error: 'Failed to update notification status.' });
    }
  });

  // Mount operational CRUD, measurements, QA, PDF certificate, QR verification, and audit routes
  app.use('/api', operationsRouter);
  app.use('/api', labWorkflowRouter);

  // Catch-all for unknown /api routes
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Frontend mounting: Vite middleware in development, static dist in production
  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DTC Calibration Management System server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
