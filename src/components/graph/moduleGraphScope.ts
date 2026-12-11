import type { NodeFamily } from './graphTypes';

/**
 * Phase 4 Decentralized Knowledge Graph — the one place a module's graph
 * scope is defined, shared by every host that opens Graph Explorer pre-
 * scoped to one module instead of the whole organization.
 *
 * LIFTED OUT OF ModuleGraphPanel (AI Stack), NOT COPIED. That component
 * originated this map for its own "Decentralized Knowledge Graph" tab; this
 * file is now the single source of truth so a real per-screen entry point
 * (App.tsx's `exploreModuleInGraph`) and the AI Stack panel can never drift
 * apart on what "this module's graph" means.
 *
 * TWO DIFFERENT SCOPING MECHANISMS, BECAUSE THE BACKEND HAS TWO.
 * `initialInclude` narrows WHICH relationship types overview() fetches (an
 * intelligence-family concept: signals, evidence, decisions, capabilities).
 * Department/Person nodes are part of every overview's ORGANIZATION
 * STRUCTURE regardless of `include` — there is no narrower "branch" for them
 * to request — so Departments/People scope instead via `initialNodeFamilies`,
 * the client-side entity filter, to the one family the module is about.
 *
 * KEYED BY THE SAME `View` STRINGS APP.TSX ALREADY USES, not a parallel
 * module-id scheme — a module gets a scope entry here by being one of the
 * real screens in the app, nothing more.
 *
 * ONLY MODULES WITH VERIFIED, REAL GRAPH DATA BEHIND THEM ARE LISTED. A
 * module whose screen has no KG read or write today (Execution Center, at
 * the time this map was written — see the project's own KG/CG/RAG status
 * audit) is deliberately absent: an empty "module graph" button is the
 * decorative-button-with-no-backend this project's own execution rules
 * refuse to ship.
 */
export const MODULE_GRAPH_SCOPE: Readonly<Record<string, { initialInclude?: string[]; initialNodeFamilies?: NodeFamily[] }>> = {
  capabilities: { initialInclude: ['capabilities'] },
  signals: { initialInclude: ['signals'] },
  evidence: { initialInclude: ['evidence'] },
  decisionintel: { initialInclude: ['decisions'] },
  departments: { initialNodeFamilies: ['organization'] },
  people: { initialNodeFamilies: ['people'] },
  /** Deliberation's own data: recommendations under review and the decisions made on them. */
  deliberation: { initialInclude: ['decisions', 'recommendations'] },
  /** What an ingestion commit actually writes to the graph (see IngestionService) — signals and their evidence. */
  ingestion: { initialInclude: ['signals', 'evidence'] },
  /**
   * Command Center / Organization Overview — already reads the graph via
   * OperationalIntelligenceController::graphBriefing() (see that endpoint's
   * own GraphRagNarrativePanel wiring); the module-graph button scopes to
   * the same organization-structure family that reading already covers,
   * same as Departments above.
   */
  home: { initialNodeFamilies: ['organization'] },
  /**
   * Executive Dashboard — already reads the graph via
   * AnalyticsController::executiveGraphBriefing(), a graph-grounded summary
   * over this organization's capabilities and decisions.
   */
  executive: { initialInclude: ['capabilities', 'decisions'] },
  /**
   * Organizational Knowledge (Mental Models) — already reads the graph via
   * OrganizationIntelligenceController::graphBriefing(), an org-wide read;
   * same family as Departments/home, for the same reason.
   */
  mentalmodels: { initialNodeFamilies: ['organization'] },
  /**
   * Memory — already reads the graph via
   * OrganizationalMemoryController::decisionLineage() (Decision -> Outcome
   * -> Learning), the same scope decisionintel already uses.
   */
  memory: { initialInclude: ['decisions'] },
};
