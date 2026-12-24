import { request } from './client.js';

/**
 * graph.reason — the 6th Universal Graph Intelligence API capability, EB's
 * own implementation. POST graph-intelligence/{tenantId}/reason. Mirrors
 * contextGraph.ts's convention (a thin, typed wrapper over the shared
 * `request()` helper, no logic of its own).
 */

export type FindingSubjectType = 'person' | 'department' | 'organization';

export interface FindingConfidence {
  model: 'measured' | 'rule_based' | 'ai_estimate' | 'kind' | 'weighted_component' | 'plain_score';
  value: number | string | null;
  band: string | null;
  basis: unknown;
}

export interface Finding {
  signal_key: string;
  domain: string;
  score: number | null;
  severity: string;
  confidence: FindingConfidence;
  headline: string;
  narrative: string;
  graph_path: unknown[] | null;
  evidence: Array<Record<string, unknown>>;
  governed: boolean;
  persisted: boolean;
  /** EB-only: IntelligenceOutputContract::FINDING_TYPES — distinguishes a verified fact from a hypothesis. */
  finding_type?: string;
}

export interface GraphReasonResult {
  findings: Finding[];
  restricted: boolean;
  reason: string | null;
}

interface Envelope<T> {
  success: boolean;
  message: string;
  data: T | null;
  errors: unknown;
}

export const graphReasonApi = {
  reason: async (tenantId: string, subjectType: FindingSubjectType, subjectId: string): Promise<GraphReasonResult> => {
    const envelope: Envelope<GraphReasonResult> = await request(`/graph-intelligence/${tenantId}/reason`, {
      method: 'POST',
      body: JSON.stringify({ subject: { entity: subjectType, id: subjectId } }),
    });

    if (!envelope.success || !envelope.data) {
      throw new Error(envelope.message || 'The reasoning request failed.');
    }

    return envelope.data;
  },
};
