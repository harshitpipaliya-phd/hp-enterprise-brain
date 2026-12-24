import { request } from './client.js';

/**
 * The Finding contract's browser-reachable read — POST /graph/{tenantId}/findings
 * (and its patterns/root-cause/risk-indicators presets), EB's own-SPA door onto
 * `GraphIntelligenceController::findings()` etc. Deliberately a different path
 * from `graph-intelligence/{tenantId}/findings`, which is reserved for the
 * `jwt.cross_product` K-12/G2G callers — see routes/api.php's own comment.
 *
 * Deliberately separate from graphReason.ts's `Finding`/`GraphReasonResult`
 * types: that capability returns live, unclassified findings; every finding
 * here carries a real VALIDATED_FACT/HYPOTHESIS/PREDICTION classification via
 * App\Domain\Undetermined\SufficiencyCheck, plus evidence and limitations.
 */

export const CLASSIFIED_FINDING_CLASSIFICATIONS = ['VALIDATED_FACT', 'HYPOTHESIS', 'PREDICTION'] as const;
export type ClassifiedFindingClassification = (typeof CLASSIFIED_FINDING_CLASSIFICATIONS)[number];

export interface ClassifiedFindingEvidenceItem {
  ref_type: string;
  id: number | string | null;
  kind: string;
  role: string;
  summary: string;
  verified: boolean;
  is_generated: boolean;
  [key: string]: unknown;
}

export interface ClassifiedFinding {
  id: string;
  persisted: boolean;
  tenant_scope: Record<string, unknown>;
  finding_type: string;
  claim_kind: 'observation' | 'structural_inference' | 'explanatory_inference' | 'forecast';
  classification: ClassifiedFindingClassification;
  classification_basis: unknown;
  statement: string;
  confidence: number | null;
  confidence_basis: { kind: string; method: string | null; explanation: string };
  evidence: ClassifiedFindingEvidenceItem[];
  graph_paths: unknown[];
  source_ref: { table: string | null; id: number | string | null };
  detected_at: string;
  review: { status: string; reviewed_by: string | null; reviewed_at: string | null };
  limitations: string[];
  asserts_causation: boolean;
  explanation: string;
}

export interface ClassifiedFindingSourceReport {
  key: string;
  state: string;
  reason?: string | null;
}

export interface FindingsResult {
  findings: ClassifiedFinding[];
  undetermined: Array<Record<string, unknown>>;
  sources: ClassifiedFindingSourceReport[];
}

interface Envelope<T> {
  success: boolean;
  message: string;
  data: T | null;
  errors: unknown;
}

async function post(path: string): Promise<FindingsResult> {
  const envelope: Envelope<FindingsResult> = await request(path, { method: 'POST', body: JSON.stringify({}) });

  if (!envelope.success || !envelope.data) {
    throw new Error(envelope.message || 'The findings request failed.');
  }

  return envelope.data;
}

export const findingsApi = {
  retrieve: (tenantId: string): Promise<FindingsResult> => post(`/graph/${tenantId}/findings`),
  patterns: (tenantId: string): Promise<FindingsResult> => post(`/graph/${tenantId}/patterns`),
  rootCause: (tenantId: string): Promise<FindingsResult> => post(`/graph/${tenantId}/root-cause`),
  riskIndicators: (tenantId: string): Promise<FindingsResult> => post(`/graph/${tenantId}/risk-indicators`),
};
