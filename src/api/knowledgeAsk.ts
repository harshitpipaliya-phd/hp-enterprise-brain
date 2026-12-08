import { request } from './client.js';
import type { ContextGraphSubjectType } from './contextGraph';

/**
 * Phase 6 GraphRAG — POST knowledge/{tenantId}/ask. Stateless: one question,
 * one grounded answer, no persisted session (unlike conversationApi). Mirrors
 * KnowledgeAskController::ask()/GraphRagContextBuilder::build().
 */

export type KnowledgeAskAnswerStatus =
  | 'ok' | 'ok_no_evidence' | 'ai_not_configured' | 'ai_call_failed' | 'ai_response_not_json';

export interface KnowledgeAskSource { id: string; type: string; score: number; excerpt: string }

export interface KnowledgeAskResponse {
  query: string;
  documentsFound: number;
  answer: string | null;
  answerStatus: KnowledgeAskAnswerStatus;
  /** Present only on the ok/ok_no_evidence branches — see KnowledgeAskController::ask(). */
  sources?: KnowledgeAskSource[];
}

export interface KnowledgeAskOptions {
  /**
   * Phase 5 Context Graph — reuses ContextGraphSubjectType rather than its
   * own copy of the union, so a backend-supported subject (e.g. Department,
   * added in Phase 5) can never be accepted by Context Graph but silently
   * rejected here by a second, un-synced list of allowed types.
   */
  subjectType?: ContextGraphSubjectType;
  subjectId?: string;
}

export const knowledgeAskApi = {
  ask: (tenantId: string, query: string, options: KnowledgeAskOptions = {}): Promise<KnowledgeAskResponse> =>
    request(`/knowledge/${tenantId}/ask`, { method: 'POST', body: JSON.stringify({ query, ...options }) }),
};
