import { request } from './client.js';

/**
 * Relationship Discovery & Analytics — two real, distinct engines behind one
 * screen, both confirmed live against hpbrain_backend:
 *
 * 1. `GraphAnalyticsController` (`graph/analytics/...`, plain `jwt` + `tenant`
 *    + `permission:read`, routes/api.php ~line 1402) — ad-hoc, stateless reads
 *    over `RelationshipDiscoveryService`/`GraphAnalyticsService`. No stored
 *    queue; every call re-runs the Cypher live. Confirmed working empty-tenant
 *    (200, `{mode, count: 0, discoveries: []}`) during verification.
 *
 * 2. `RelationshipRecommendationController` (`graph/{tenantId}/
 *    relationship-recommendations...`) — the PERSISTED review queue for
 *    candidates `RelationshipIngestService` already wrote as PENDING_APPROVAL
 *    (backed by `relationship_recommendations` +
 *    `relationship_recommendation_events`, governed by
 *    `RelationshipRecommendationGovernanceService`). This route group also
 *    sits behind `jwt.cross_product`, built for K-12/G2G's server-side
 *    review UIs — but `AuthenticateCrossProductCaller::tryHumanToken()`
 *    accepts EB's own ordinary human access token through the same
 *    `Jwt::verify()` path `jwt` itself uses, so this SPA's existing session
 *    reaches it too. Confirmed live: a seeded PENDING_APPROVAL row was
 *    listed and rejected through these exact paths during verification.
 */

export type DiscoverMode = 'indirect' | 'missing';

export interface IndirectDiscovery {
  kind: 'indirect';
  status: string;
  source_label: string;
  source_id: string;
  target_label: string;
  target_id: string;
  bridge_label: string;
  bridge_id: string;
  path_types: string[];
  path_count: number;
}

export interface MissingDiscovery {
  kind: 'missing';
  status: string;
  source_label: string;
  source_id: string;
  target_label: string;
  target_id: string;
  common_neighbors: number;
  structural_score: number;
}

export type Discovery = IndirectDiscovery | MissingDiscovery;

export interface DiscoverResult {
  mode: DiscoverMode;
  count: number;
  discoveries: Discovery[];
}

export interface CentralityNode {
  id: string;
  label: string;
  degree: number;
  normalized_degree: number;
}

export interface CentralityResult {
  metric: string;
  count: number;
  nodes: CentralityNode[];
}

export interface RelationshipRecommendation {
  id: string;
  tenant_id: string;
  source_label: string;
  source_id: string;
  target_label: string;
  target_id: string;
  relationship_type: string;
  status: string;
  confidence: string | number;
  evidence_valid: number | boolean;
  evidence_ids: string;
  contradictions: string;
  source_product: string | null;
  discovery_method: string | null;
  evidence: string | null;
  external_relationship_id: string | null;
  reviewed_by: string | null;
  review_reason: string | null;
  reviewed_at: string | null;
  promoted_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DataEnvelope<T> {
  data: T;
}

export const relationshipAnalyticsApi = {
  /** GET /graph/analytics/discover?tenant_id=&label=&mode=&limit= */
  discover: async (tenantId: string, label: string, mode: DiscoverMode, limit = 25): Promise<DiscoverResult> =>
    request(`/graph/analytics/discover?${new URLSearchParams({
      tenant_id: tenantId, label, mode, limit: String(limit),
    })}`),

  /** GET /graph/analytics/centrality?tenant_id=&label=&limit= */
  centrality: async (tenantId: string, label: string, limit = 25): Promise<CentralityResult> =>
    request(`/graph/analytics/centrality?${new URLSearchParams({
      tenant_id: tenantId, label, limit: String(limit),
    })}`),
};

export const relationshipRecommendationApi = {
  /** GET /graph/{tenantId}/relationship-recommendations?status= */
  list: async (tenantId: string, status?: string): Promise<RelationshipRecommendation[]> => {
    const qs = status ? `?${new URLSearchParams({ status })}` : '';
    const envelope: DataEnvelope<RelationshipRecommendation[]> = await request(`/graph/${tenantId}/relationship-recommendations${qs}`);
    return envelope.data ?? [];
  },

  approve: async (tenantId: string, id: string, reason?: string): Promise<unknown> => {
    const envelope: DataEnvelope<unknown> = await request(`/graph/${tenantId}/relationship-recommendations/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || undefined }),
    });
    return envelope.data;
  },

  reject: async (tenantId: string, id: string, reason?: string): Promise<unknown> => {
    const envelope: DataEnvelope<unknown> = await request(`/graph/${tenantId}/relationship-recommendations/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || undefined }),
    });
    return envelope.data;
  },

  rollback: async (tenantId: string, id: string, reason?: string): Promise<unknown> => {
    const envelope: DataEnvelope<unknown> = await request(`/graph/${tenantId}/relationship-recommendations/${id}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || undefined }),
    });
    return envelope.data;
  },
};
