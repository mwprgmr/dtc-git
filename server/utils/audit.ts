import type { SupabaseClient } from '@supabase/supabase-js';

export interface AuditEntryInput {
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Persists an append-only audit log row using the authenticated user's RLS-scoped client.
 */
export async function recordAuditLog(
  client: SupabaseClient,
  entry: AuditEntryInput
): Promise<void> {
  const { error } = await client.from('audit_logs').insert({
    actor_id: entry.actorId,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId ?? null,
    metadata: entry.metadata ?? {},
  });

  if (error) {
    console.error('Audit log insert error:', error.message);
  }
}
