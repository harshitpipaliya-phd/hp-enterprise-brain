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
  /**
   * ESO Library / Execution Center / Intelligence Workspace — EsoDefinition,
   * EsoExecution, Outcome and Learning all hang off an already-synced
   * Decision (ran_via/decided_execution/resulted_in/learned_from), so the
   * same 'decisions' branch that already resolves real data is the honest
   * entry point: expanding a Decision reaches its execution, outcome and any
   * learning it produced.
   */
  esolibrary: { initialInclude: ['decisions'] },
  executions: { initialInclude: ['decisions'] },
  workspace: { initialInclude: ['decisions'] },
  /**
   * Phase 2 KG expansion — Risk is now a real, synced node type, reachable
   * by expanding the Decision/Recommendation it was raised against. Most
   * risks shown on this screen are derived-on-read (no register row, no
   * graph presence) — see Risk.registered in organizationIntelligence.ts —
   * so 'decisions' is still the honest starting branch, not a dedicated one.
   */
  analytics: { initialInclude: ['decisions'] },
  /**
   * Phase 3 KG expansion — CapabilityProficiency and CapabilityTask both
   * hang off Capability (demonstrates / breaks_down_into), so the existing
   * 'capabilities' branch already reaches them on expand.
   */
  kasbaexplorer: { initialInclude: ['capabilities'] },
  /**
   * Phase 4 KG expansion — KnowledgeAsset is a real, synced node type, reached
   * via the same 'capabilities' branch since documents/filed_under/authored_by
   * all hang off Capability/Department/Person, not off a dedicated branch.
   */
  knowledgelibrary: { initialInclude: ['capabilities'] },
  /**
   * Phase 5 KG expansion — Policy (supersedes chain) and Role (assigned_role
   * from Person) are both new, isolated node types with no relationship-
   * family branch of their own yet, so the button opens an empty overview
   * the user must search into rather than a pre-scoped branch — honest,
   * since neither hangs off an existing branch.
   */
  policies: {},
  rbac: {},
  /**
   * Phase 6 KG expansion — Workflow has no new entity of its own:
   * hpbrain_process_definitions is confirmed dead/unreferenced DDL. The real
   * "workflow" is the already-synced Decision approval chain
   * (approved_by/approved_date) plus the Decision->EsoExecution edge from
   * Phase 1 — the same 'decisions' branch Execution Center already uses.
   */
  workflow: { initialInclude: ['decisions'] },
  /**
   * Integration — ImportJob hangs off Dataset (ran_job) and Signal
   * (ingested), both reached from the existing branches.
   */
  integrations: { initialInclude: ['signals'] },
  /**
   * Audit — changed_by is reached by expanding a Decision; no dedicated
   * branch of its own.
   */
  audit: { initialInclude: ['decisions'] },
  /**
   * Document (Platform Services) — same KnowledgeAsset data as the dedicated
   * Knowledge Library screen (both read hpbrain_knowledge_assets through
   * KnowledgeLibraryController), so the same scope applies.
   */
  documents: { initialInclude: ['capabilities'] },
  /**
   * Event Bus — modelled as provenance properties on existing Signal/Case/
   * Decision nodes (GraphProjection::eventProvenance()), not a new entity —
   * 'signals' is the honest starting branch since that's where an event's
   * raisedByEventId/eventRetryCount properties are most visible today.
   */
  eventbus: { initialInclude: ['signals'] },
  /**
   * Findings — Hypothesis (and the root-cause findings derived alongside
   * it) hangs off an already-synced Case via `has_hypothesis`
   * (GraphProjection::expandHypothesis()/expandCase()), so 'cases' is the
   * honest starting branch: expanding a Case reaches its real findings.
   */
  findings: { initialInclude: ['cases'] },
  /**
   * Person Profile (cross-product) — about one Person, the same family the
   * generic People screen already scopes to.
   */
  personprofile: { initialNodeFamilies: ['people'] },
};
