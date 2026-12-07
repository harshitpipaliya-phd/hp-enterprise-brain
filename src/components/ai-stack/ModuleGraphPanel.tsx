import GraphExplorer from '../workspace/GraphExplorer';
import { MODULE_GRAPH_SCOPE } from '../graph/moduleGraphScope';

/**
 * Phase 1 KG/CG — the Decentralized Knowledge Graph panel. Reuses Graph
 * Explorer as-is (same screen, same API, same renderer) rather than a
 * second graph implementation, scoped per host view via the same
 * `initialInclude` / `initialNodeFamilies` props GraphExplorer already
 * supports for exactly this.
 *
 * NO NEW ROUTING, NO NEW API CLIENT. EB's single GraphQueryPort means
 * "decentralized" here is a view scope, not a second backend to call —
 * unlike K-12, where centralized/decentralized really are two different
 * read paths with their own SQL-fallback flag.
 *
 * THE SCOPE MAP ITSELF NOW LIVES IN moduleGraphScope.ts, SHARED WITH
 * App.tsx's real per-screen "View module graph" entry points (Phase 4) —
 * this panel and those buttons read the same definition of what each
 * module's graph is, so the two can never drift apart on it.
 */
export default function ModuleGraphPanel({ tenantId, view }: { tenantId: string; view: string }) {
  const scope = MODULE_GRAPH_SCOPE[view] ?? {};

  return <GraphExplorer tenantId={tenantId} {...scope} />;
}
