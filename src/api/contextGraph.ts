import { request } from './client.js';
import type { GraphConnection, GraphEdge, GraphFact, GraphNode } from '../components/graph/graphTypes';

/**
 * Phase 1 KG/CG — GET context-graph/{tenantId}/{subjectType}/{subjectId}.
 * Mirrors ContextGraphController::show() / ContextGraphService::build(): four
 * pure-read layers (identity, activity, relationships, history) about one
 * Person, Organization, or Department. No writes, no model call.
 *
 * Phase 5 Context Graph — 'Department' added here alongside the backend's own
 * ContextGraphService::SUBJECT_TYPES. Without this, selecting a Department
 * search result in AI Assistant would silently never fetch its Context
 * Graph — isContextGraphSubjectType() below would reject it before any
 * request was made, which is exactly the "backend exists, UI doesn't call
 * it" gap this project's own KG/CG status audit flags elsewhere.
 */

export const CONTEXT_GRAPH_SUBJECT_TYPES = ['Person', 'Organization', 'Department'] as const;
export type ContextGraphSubjectType = typeof CONTEXT_GRAPH_SUBJECT_TYPES[number];

export function isContextGraphSubjectType(entityType: string): entityType is ContextGraphSubjectType {
  return (CONTEXT_GRAPH_SUBJECT_TYPES as readonly string[]).includes(entityType);
}

export interface ContextGraphActivityItem { id: string; label: string; summary: string }
export interface ContextGraphHistoryItem { id: string; type: string; summary: string }

export interface ContextGraphResponse {
  subjectType: ContextGraphSubjectType;
  subjectId: string;
  layers: {
    /** Null when GraphQueryPort::detail() found no node for this subject. */
    identity: { node: GraphNode; facts: GraphFact[]; connections: GraphConnection[] } | null;
    activity: ContextGraphActivityItem[];
    relationships: { nodes: GraphNode[]; edges: GraphEdge[] };
    history: ContextGraphHistoryItem[];
  };
}

export const contextGraphApi = {
  show: (tenantId: string, subjectType: ContextGraphSubjectType, subjectId: string): Promise<ContextGraphResponse> =>
    request(`/context-graph/${tenantId}/${subjectType}/${encodeURIComponent(subjectId)}`),
};
