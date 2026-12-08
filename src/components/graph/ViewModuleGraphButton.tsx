import { Network } from 'lucide-react';

/**
 * Phase 4 Decentralized Knowledge Graph — "View module graph", the real
 * per-screen entry point into a module-scoped Graph Explorer.
 *
 * SAME SHAPE AS ExploreInGraphButton, DELIBERATELY. That button opens Graph
 * Explorer focused on ONE entity; this one opens it scoped to the WHOLE
 * module — the two answer different questions ("what connects to this row"
 * vs. "what does this module's own slice of the graph look like"), so they
 * are two buttons, not one with a mode switch, but they share the same
 * optional-prop/renders-nothing-when-absent contract so a host screen whose
 * module has no entry in MODULE_GRAPH_SCOPE (see that file) simply does not
 * render one — never a decorative button with nothing behind it.
 */
export function ViewModuleGraphButton({
  onExplore, className = 'u-btn u-btn-ghost u-btn-sm',
}: {
  onExplore?: () => void;
  className?: string;
}) {
  if (!onExplore) return null;

  return (
    <button
      type="button"
      className={className}
      onClick={onExplore}
      title="Open this module's own scope in Graph Explorer — the entities and relationships it actually holds"
      aria-label="View this module's graph"
    >
      <Network size={13} aria-hidden="true" />
      View module graph
    </button>
  );
}
