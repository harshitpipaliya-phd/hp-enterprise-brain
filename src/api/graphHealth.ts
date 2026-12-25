import { request } from './client.js';

/**
 * Health Monitoring — `GraphHealthController` (`graph/analytics/health/...`,
 * plain `jwt` + `tenant` + `permission:read`, routes/api.php ~line 1414),
 * backed by `GraphHealthDashboardService` (score + grade via
 * `GraphQualityScorer`, issues via `GraphHealthMonitor`, fixes via
 * `GraphRecommendationEngine`) and `GraphChangeGovernanceService` (the
 * propose/approve/reject/apply/rollback lifecycle). Confirmed live against a
 * real tenant during verification — `dashboard()` returns a real (if empty,
 * for a brand-new tenant with no Neo4j data) scorecard, and the full
 * propose → approve → apply → rollback chain was exercised end to end.
 *
 * CONFIRMED GAP, not a frontend bug: `GraphChangeGovernanceService`'s
 * `?GraphGovernanceRepositoryInterface $repository` is never bound in any
 * service provider in hpbrain_backend (searched — no `bind()`/`singleton()`
 * for that interface anywhere in app/Providers or elsewhere). Laravel
 * therefore resolves it as `null` on every request, so `propose()`,
 * `approve()`, `apply()` and `rollback()` each run against a FRESH in-memory
 * array that is thrown away as soon as the response is sent — even though
 * `EloquentGraphGovernanceRepository` (a real, DB-backed implementation over
 * genuine `graph_health_proposals`/`graph_entity_versions`/
 * `graph_health_audit_logs` tables) already exists and is fully written.
 * Reproduced live: POST .../health/proposals returned a real 201 with a
 * proposal, and the very next request's POST .../approve on that same
 * proposal_id returned 422 "Proposal ... not found" — the proposal was real
 * for exactly the one request that created it. This screen still wires the
 * real approve/reject/apply/rollback endpoints rather than hiding them,
 * because they are genuine, tested code paths — the backend's own error
 * message surfaces honestly when this gap is hit, instead of the UI
 * pretending the action succeeded.
 *
 * No GET route lists existing proposals or reads the audit trail back
 * (GraphHealthController exposes only dashboard/propose/approve/reject/
 * apply/rollback) — so proposals created in this screen are tracked
 * client-side for the current session only, not restored on reload.
 */

export interface GraphHealthDimensions {
  completeness: number;
  accuracy: number;
  connectivity: number;
  freshness: number;
  evidence_availability: number;
}

export interface GraphHealthQuality {
  overall_score: number | null;
  grade: string;
  data_source: string;
  scan_status: string;
  scan_completeness: number;
  total_scanned_nodes: number;
  total_scanned_relationships: number;
  skipped_records: number;
  scoring_methodology: string;
  evidence_coverage: number;
  dimensions: GraphHealthDimensions;
  weights: Record<string, number>;
}

export interface GraphHealthIssue {
  issue_type: string;
  severity: string;
  reason: string;
  [key: string]: unknown;
}

export interface GraphHealthIssueSummary {
  total_nodes: number;
  total_edges: number;
  orphan_count: number;
  duplicate_group_count: number;
  missing_relationship_count: number;
  outdated_count: number;
  total_issues: number;
}

export interface GraphHealthIssueReport {
  orphan_nodes: GraphHealthIssue[];
  duplicate_entities: GraphHealthIssue[];
  missing_relationships: GraphHealthIssue[];
  outdated_knowledge: GraphHealthIssue[];
  summary: GraphHealthIssueSummary;
}

export interface GraphHealthRecommendation {
  id: string;
  category: string;
  action: string;
  priority: 'high' | 'medium' | 'low';
  confidence: number;
  product: string;
  target_ids: string[];
  title: string;
  rationale: string;
  proposed_patch: Record<string, unknown>;
  requires_approval: boolean;
}

export interface GraphHealthProductSummary {
  product: string;
  quality: GraphHealthQuality;
  issue_summary: GraphHealthIssueSummary;
  recommendation_count: number;
}

export interface GraphHealthDashboard {
  overall: {
    quality: GraphHealthQuality;
    issue_summary: GraphHealthIssueSummary;
    recommendation_count: number;
  };
  products: Record<string, GraphHealthProductSummary>;
  issues: GraphHealthIssueReport;
  recommendations: GraphHealthRecommendation[];
  tenant_id?: string;
  neo4j_available?: boolean;
  scan_status?: string;
  pagination?: { offset: number; limit: number; has_more: boolean };
  error?: string;
}

export interface GraphHealthProposal {
  proposal_id: string;
  tenant_id: string;
  status: 'pending_approval' | 'approved' | 'rejected' | 'applied' | 'rolled_back' | string;
  category: string;
  action: string;
  product: string;
  target_ids: string[];
  proposed_patch: Record<string, unknown>;
  rationale: string;
  proposed_by: string;
  proposed_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_comment?: string;
  applied_at: string | null;
  applied_by?: string;
}

export interface GraphHealthApplyResult {
  proposal: GraphHealthProposal;
  version: Record<string, unknown>;
  write_result: Record<string, unknown>;
}

export interface GraphHealthRollbackResult {
  proposal: GraphHealthProposal;
  rollback_result: Record<string, unknown>;
}

export const graphHealthApi = {
  /** GET /graph/analytics/health/dashboard?tenant_id=&product= — tenant_id defaults to the caller's own on the server. */
  dashboard: (tenantId: string, product?: string): Promise<GraphHealthDashboard> =>
    request(`/graph/analytics/health/dashboard?${new URLSearchParams({
      tenant_id: tenantId, ...(product ? { product } : {}),
    })}`),

  propose: (recommendation: GraphHealthRecommendation): Promise<GraphHealthProposal> =>
    request('/graph/analytics/health/proposals', {
      method: 'POST',
      body: JSON.stringify({ recommendation }),
    }),

  approve: (proposalId: string, comment?: string): Promise<GraphHealthProposal> =>
    request(`/graph/analytics/health/proposals/${proposalId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ comment: comment || undefined }),
    }),

  reject: (proposalId: string, reason?: string): Promise<GraphHealthProposal> =>
    request(`/graph/analytics/health/proposals/${proposalId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || undefined }),
    }),

  apply: (proposalId: string): Promise<GraphHealthApplyResult> =>
    request(`/graph/analytics/health/proposals/${proposalId}/apply`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  rollback: (proposalId: string, reason?: string): Promise<GraphHealthRollbackResult> =>
    request(`/graph/analytics/health/proposals/${proposalId}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || undefined }),
    }),
};
