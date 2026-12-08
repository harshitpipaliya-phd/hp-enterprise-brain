
import { request } from './client.js';

export const api = {
  // Search (Sprint 7) — Postgres business-object search
  search: (tenantId: string, q: string, types?: string[]) =>
    request(`/search/${tenantId}?q=${encodeURIComponent(q)}${types?.length ? `&types=${types.join(',')}` : ''}`),

  // Workspace (Story 9)
  getWorkspace: (tenantId: string) => request(`/workspace/${tenantId}`),
  getSignalChain: (tenantId: string, signalId: string) => request(`/workspace/${tenantId}/signal/${signalId}/chain`),
  getHomeMetrics: (tenantId: string) => request(`/workspace/${tenantId}/home-metrics`),

  // Evidence (Story 2)
  /**
   * Evidence for a tenant.
   *
   * `params` narrows it — `since` (ISO) and `limit` (max 5000). Omitting both
   * still returns everything, so nothing that already calls this changes
   * behaviour. It exists because the unbounded call was measured at 8.95 MB
   * over 6,258 ms on the Lions tenant to render a screen showing 25 rows.
   */
  listEvidence: (tenantId: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/evidence/${tenantId}${qs ? `?${qs}` : ''}`);
  },
  collectEvidence: (body: Record<string, unknown>) => request('/evidence', { method: 'POST', body: JSON.stringify(body) }),

  // Reasoning (Story 3)
  reason: (body: Record<string, unknown>) => request('/reasoning', { method: 'POST', body: JSON.stringify(body) }),
  getReasoningForSignal: (tenantId: string, signalId: string) => request(`/reasoning/${tenantId}/signal/${signalId}`),

  // Recommendations (Story 4)
  listRecommendations: (tenantId: string, status?: string) =>
    request(`/recommendations/${tenantId}${status ? `?status=${status}` : ''}`),
  generateRecommendation: (body: Record<string, unknown>) => request('/recommendations', { method: 'POST', body: JSON.stringify(body) }),

  // Decisions (Story 6, Executor Resolver)
  listDecisions: (tenantId: string) => request(`/decisions/${tenantId}`),
  /** POST /api/v1/decisions — records the decision to act on a recommendation. */
  approveRecommendation: (tenantId: string, recommendationId: string, rationale: string) =>
    request('/decisions', { method: 'POST', body: JSON.stringify({ tenantId, recommendationId, rationale }) }),
  /**
   * POST /api/v1/decisions/{tenantId}/{id}/approve — the governance act on an
   * already-recorded decision. Distinct from creating one, and gated on the
   * decision.approve permission rather than plain create.
   */
  approveDecision: (tenantId: string, id: string, body: Record<string, unknown> = {}) =>
    request(`/decisions/${tenantId}/${id}/approve`, { method: 'POST', body: JSON.stringify(body) }),
  rejectDecision: (tenantId: string, id: string, body: Record<string, unknown>) =>
    request(`/decisions/${tenantId}/${id}/reject`, { method: 'POST', body: JSON.stringify(body) }),

  // Outcomes (Story 7)
  listOutcomes: (tenantId: string) => request(`/outcomes/${tenantId}`),
  captureOutcome: (body: Record<string, unknown>) => request('/outcomes', { method: 'POST', body: JSON.stringify(body) }),

  // Learnings (Story 8)
  listLearnings: (tenantId: string) => request(`/learnings/${tenantId}`),
  /** GET /api/v1/learnings/{tenantId}/reusable — the subset flagged for reuse. */
  listReusableLearnings: (tenantId: string) => request(`/learnings/${tenantId}/reusable`),
  extractLearning: (body: Record<string, unknown>) => request('/learnings', { method: 'POST', body: JSON.stringify(body) }),
};

export const decisionIntelligenceApi = {
  // Risks (Sprint 4 Story 6)
  listRisks: (tenantId: string) => request(`/risks/${tenantId}`),
  assessRisk: (body: Record<string, unknown>) => request('/risks', { method: 'POST', body: JSON.stringify(body) }),
  mitigateRisk: (tenantId: string, id: string, mitigation: string) =>
    request(`/risks/${tenantId}/${id}/mitigate`, { method: 'POST', body: JSON.stringify({ mitigation }) }),

  // Policies (Sprint 4 Story 5)
  listPolicies: (tenantId: string) => request(`/policies/${tenantId}`),

  // Analytics (Sprint 4 Story 9)
  getAnalytics: (tenantId: string) => request(`/analytics/${tenantId}`),
  getExecutiveSummary: (tenantId: string) => request(`/analytics/${tenantId}/executive-summary`),
  // Same underlying executiveSummary() computation IntelligenceOverviewController::enterpriseOverview()
  // already reuses for the strengths/weaknesses panel below — this just asks the LLM to explain
  // those same deterministic figures in plain language. Called on demand (it's billed), never automatically.
  getExecutiveNarrative: (tenantId: string) => request(`/analytics/${tenantId}/executive-summary/narrative`),
  /**
   * Phase 8 — AnalyticsController::executiveGraphBriefing(). Unlike
   * getExecutiveNarrative() above (a plain AiGateway::complete() call over
   * precomputed figures), this one is genuinely graph-grounded: it reads
   * GraphQueryPort::summary()/overview() and refuses to narrate at all when
   * the graph has nothing to ground on (narrativeStatus: 'no_evidence').
   * Found by this project's own KG/CG/RAG status audit as a real, built,
   * fully-tested endpoint with zero frontend callers before this. Billed,
   * so called only on an explicit click, never automatically.
   */
  getExecutiveGraphBriefing: (tenantId: string) => request(`/analytics/${tenantId}/executive-summary/graph-briefing`),
  getDecisionIntelligence: (tenantId: string) => request(`/analytics/${tenantId}/decision-intelligence`),
  getDeliberationOverview: (tenantId: string, page = 1, pageSize = 8) =>
    request(`/analytics/${tenantId}/deliberation-overview?page=${page}&pageSize=${pageSize}`),
  getEnterpriseOverview: (tenantId: string) => request(`/analytics/${tenantId}/enterprise-overview`),
  getExecutionOverview: (tenantId: string, page = 1, pageSize = 12, status = 'active') =>
    request(`/analytics/${tenantId}/execution-overview?page=${page}&pageSize=${pageSize}&status=${encodeURIComponent(status)}`),
  getTrend: (tenantId: string, metric: string, days = 180, dimension?: string) =>
    request(
      `/analytics/${tenantId}/trend?metric=${encodeURIComponent(metric)}&days=${days}${dimension ? `&dimension=${encodeURIComponent(dimension)}` : ''}`,
      { globalLoader: 'none' },
    ),

  // Executors (Sprint 3) — the real data behind the Multi-Agent Monitor
  listExecutors: (tenantId: string) => request(`/executors/${tenantId}`),
  /** POST /api/v1/executors */
  createExecutor: (body: Record<string, unknown>) =>
    request('/executors', { method: 'POST', body: JSON.stringify(body) }),

  // Evidence (Sprint 2) — the api object already has listEvidence/collectEvidence; this is the one genuinely missing method
  getEvidenceForSignal: (tenantId: string, signalId: string) => request(`/evidence/${tenantId}/signal/${signalId}`),

  /**
   * GET /recommendations/{tenantId}/{id}/case-context — what a recommendation
   * actually cited (`groundedOn`), and what its case holds besides
   * (`caseContext`). The two halves are kept apart by the endpoint on purpose;
   * a caller that merges them is claiming the case's other evidence supported
   * the recommendation, and it did not.
   */
  getRecommendationCaseContext: (tenantId: string, recommendationId: string) =>
    request(`/recommendations/${tenantId}/${recommendationId}/case-context`),
  proposeRecommendationDecision: (tenantId: string, recommendationId: string, rationale: string) =>
    request('/decisions', { method: 'POST', body: JSON.stringify({ tenantId, recommendationId, rationale }) }),
  approveDecision: (tenantId: string, id: string, body: Record<string, unknown> = {}) =>
    request(`/decisions/${tenantId}/${id}/approve`, { method: 'POST', body: JSON.stringify(body) }),
  rejectDecision: (tenantId: string, id: string, body: Record<string, unknown>) =>
    request(`/decisions/${tenantId}/${id}/reject`, { method: 'POST', body: JSON.stringify(body) }),
};
