import { request } from './client.js';

/**
 * Shared Context Graph — GET /shared-context/{tenantId}. Mirrors
 * `App\Domain\SharedContext\ContextObject::toArray()` field-for-field (see
 * `hpbrain_backend/docs/context-graph/SHARED_CONTEXT_CONTRACT_V1.md`).
 *
 * DISPLAY ONLY — NEVER AN AUTHORIZATION INPUT. This fetch exists to drive UI
 * state (a role badge, a "this used N/M verified graph references"
 * indicator). It is never sent back to any backend endpoint as a trusted
 * value — the real chat/ask/decision request resolves its OWN context,
 * server-side, from that request's own verified identity. See the
 * trust-boundary section of the production integration plan.
 */

export type KnowledgeRefSource = 'neo4j_live' | 'sql_projection' | 'not_synced' | 'graph_unavailable';

export interface KnowledgeRef {
  entityType: string;
  entityId: string;
  tenantId: string;
  source: KnowledgeRefSource;
  verified: boolean;
}

export interface SharedContextObject {
  contextSchemaVersion: number;
  tenantId: string;
  userId: string;
  sessionId: string | null;
  taskId: string | null;
  intentHint: string | null;
  role: string | null;
  roleCategory: string | null;
  module: string | null;
  authorizationScope: string[];
  entityType: string | null;
  entityId: string | null;
  knowledgeRefs: KnowledgeRef[];
  /** Advisory only — 'mixed' must never be read as "verified". See each knowledgeRefs[i] for that. */
  knowledgeGraphSource: KnowledgeRefSource | 'mixed' | null;
  situation: string | null;
  decisionId: string | null;
  decisionType: string | null;
  evidenceRefs: unknown[];
  confidence: number | null;
  explanation: string | null;
  sourceRecordRefs: Array<{ entityType: string; entityId: string }>;
  assemblyTimestamp: string;
  accessControlResult: string;
  traceId: string;
}

/**
 * `request()` (src/api/client.ts) throws `ApiError` on any non-2xx response
 * — a `Rejected` result (`unauthorized`/`ambiguous_scope`/`not_found`) comes
 * back as a 403/422/404 from `SharedContextController`, never as a resolved
 * value with a `reason` field. Callers catch the rejection the same way
 * every other `request()` caller in this codebase already does (see
 * `ContextPanel`'s existing `.catch()` for `contextGraphApi.show()`).
 */
export const sharedContextApi = {
  show: (
    tenantId: string,
    params?: { entityType?: string; entityId?: string; taskId?: string; module?: string },
  ): Promise<SharedContextObject> => {
    const query = new URLSearchParams();
    if (params?.entityType) query.set('entityType', params.entityType);
    if (params?.entityId) query.set('entityId', params.entityId);
    if (params?.taskId) query.set('taskId', params.taskId);
    if (params?.module) query.set('module', params.module);
    const qs = query.toString();

    return request(`/shared-context/${tenantId}${qs ? `?${qs}` : ''}`);
  },
};
