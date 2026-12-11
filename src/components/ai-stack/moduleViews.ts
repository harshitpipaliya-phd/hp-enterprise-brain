/**
 * Which HP Brain screens carry a module AI Stack, and under which module key.
 *
 * Deliberately tiny and free of imports: the app shell reads it on every navigation
 * to decide whether to offer the toggle, so it must not pull the AI Stack screens (or
 * the descriptors) into the main bundle. Those load only when the toggle is used.
 *
 * The keys are the `hpbrain_ai_modules.module_key` values the backend scopes every
 * AI Stack request by. Screens absent from this map — Command Center, Ingestion,
 * Executive Dashboard, Decision Analytics, AI Assistant, Settings — have no AI Stack,
 * by the agreed design.
 */
export const AI_STACK_VIEWS: Readonly<Record<string, { key: string; label: string }>> = {
  departments: { key: 'departments', label: 'Departments' },
  people: { key: 'people', label: 'People' },
  capabilities: { key: 'capabilities', label: 'Capabilities' },
  signals: { key: 'signals', label: 'Signals' },
  evidence: { key: 'evidence', label: 'Evidence' },
  deliberation: { key: 'deliberation', label: 'Deliberation' },
  workspace: { key: 'intelligence_workspace', label: 'Intelligence Workspace' },
  executions: { key: 'executions', label: 'Execution Center' },
  decisionintel: { key: 'decision_analytics', label: 'Decision Intelligence' },
  mentalmodels: { key: 'mental_models', label: 'Organizational Knowledge' },
  graph: { key: 'knowledge_graph', label: 'Graph Explorer' },
  kasbaexplorer: { key: 'kasba', label: 'KASBA Explorer' },
  knowledgelibrary: { key: 'knowledge_library', label: 'Knowledge Library' },
  memory: { key: 'organisational_memory', label: 'Memory' },
  esolibrary: { key: 'eso', label: 'ESO Library' },
  agents: { key: 'agents', label: 'Agent Monitor' },
  tasks: { key: 'tasks', label: 'Task Orchestrator' },
  policies: { key: 'policies', label: 'Policy Management' },
};

/**
 * Phase 1 KG/CG — which HP Brain screens also carry a Decentralized
 * Knowledge Graph toggle, beside (not instead of) their AI Stack toggle.
 *
 * A SEPARATE MAP FROM AI_STACK_VIEWS, DELIBERATELY. The `graph` module
 * descriptor above configures AI Stack governance (report sources, policy
 * copy, agent bindings) for Graph Explorer as a HOST SCREEN — a different
 * question from "show a capabilities-scoped graph browser here too". A
 * screen can therefore appear in one map, both, or neither.
 *
 * KEPT IN SYNC WITH `MODULE_GRAPH_SCOPE` (`../graph/moduleGraphScope`), NOT
 * A SEPARATE DECISION. Every entry here mirrors an entry there — this map
 * only decides whether that same, already-real scope is ALSO reachable as
 * an inline AI-Stack tab, beside the header button `ViewModuleGraphButton`
 * already gives every scoped screen. A screen with a `MODULE_GRAPH_SCOPE`
 * entry but no `AI_STACK_VIEWS` entry of its own (Command Center/`home`,
 * Executive Dashboard/`executive`) cannot appear here either — there is no
 * AI Stack tab bar on those screens for a graph tab to join.
 *
 * Previously this map's own docblock reasoned about `initialNodeFamilies`
 * (an entity-family scope) vs. `initialInclude` (a relationship-family
 * scope) as if only the former were "real" — Deliberation was excluded on
 * that basis even though it already had a genuine, non-fabricated
 * `initialInclude` entry in `MODULE_GRAPH_SCOPE` (recommendations under
 * review and the decisions made on them). That distinction doesn't
 * actually hold: both scoping mechanisms are equally real. Corrected by
 * converging this map onto `MODULE_GRAPH_SCOPE` directly — Deliberation
 * (the original inconsistency), plus Organizational Knowledge/
 * `mentalmodels` and Memory (both newly scoped, each already reading the
 * graph via its own `graphBriefing()`/`decisionLineage()` endpoint) are
 * added here for exactly that reason.
 *
 * INGESTION IS NOT ADDED, DESPITE ALSO HAVING A REAL `MODULE_GRAPH_SCOPE`
 * ENTRY. `ModuleAiStackFrame` resolves `AI_STACK_VIEWS[view]` first and
 * returns early (no toggle bar at all) when that lookup misses — and
 * Ingestion has no `AI_STACK_VIEWS` entry at all, by this file's own
 * existing "no AI Stack" design for that screen. An entry here for it would
 * be dead: `graphEntry` is never even read once `entry` is undefined. Its
 * header-button entry point (`ViewModuleGraphButton`, via
 * `MODULE_GRAPH_SCOPE` alone) remains its only real one.
 *
 * DELIBERATELY NOT EXTENDED to the remaining AI Stack views (Intelligence
 * Workspace, Execution Center, Graph Explorer itself, KASBA Explorer,
 * Knowledge Library, ESO Library, Agent Monitor, Task Orchestrator, Policy
 * Management): none of those has a `MODULE_GRAPH_SCOPE` entry, because none
 * has a real graph-backed read behind it today — a graph toggle with
 * nothing truthful to show would be the fabricated-empty-state this feature
 * exists to avoid.
 */
export const AI_STACK_GRAPH_VIEWS: Readonly<Record<string, { key: string; label: string }>> = {
  departments: { key: 'departments', label: 'Decentralized Knowledge Graph' },
  people: { key: 'people', label: 'Decentralized Knowledge Graph' },
  capabilities: { key: 'capabilities', label: 'Decentralized Knowledge Graph' },
  signals: { key: 'signals', label: 'Decentralized Knowledge Graph' },
  evidence: { key: 'evidence', label: 'Decentralized Knowledge Graph' },
  decisionintel: { key: 'decision_analytics', label: 'Decentralized Knowledge Graph' },
  deliberation: { key: 'deliberation', label: 'Decentralized Knowledge Graph' },
  mentalmodels: { key: 'mental_models', label: 'Decentralized Knowledge Graph' },
  memory: { key: 'organisational_memory', label: 'Decentralized Knowledge Graph' },
  // Phase 1 KG expansion — EsoDefinition/EsoExecution/Outcome/Learning are
  // now real, synced node types (see moduleGraphScope.ts's matching entries).
  esolibrary: { key: 'eso', label: 'Decentralized Knowledge Graph' },
  executions: { key: 'executions', label: 'Decentralized Knowledge Graph' },
  workspace: { key: 'intelligence_workspace', label: 'Decentralized Knowledge Graph' },
  // Phase 3 KG expansion — CapabilityProficiency/CapabilityTask are now real, synced node types.
  kasbaexplorer: { key: 'kasba', label: 'Decentralized Knowledge Graph' },
  // Phase 4 KG expansion — KnowledgeAsset is now a real, synced node type.
  knowledgelibrary: { key: 'knowledge_library', label: 'Decentralized Knowledge Graph' },
  // Phase 5 KG expansion — Policy's supersedes chain is now real and synced.
  // RBAC has no entry here: 'rbac' is not a real hpbrain_ai_modules key (it's
  // a Platform Services screen with no AI Stack governance module behind it
  // today), so it gets only the moduleGraphScope.ts button, not this tab.
  policies: { key: 'policies', label: 'Decentralized Knowledge Graph' },
};
