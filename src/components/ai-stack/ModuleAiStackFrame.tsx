import React from 'react';
import { GitBranch, Sparkles } from 'lucide-react';

import { Spinner } from '../../ui';
import { canUseAiStack } from './adapters/use-permission';
import { AI_STACK_GRAPH_VIEWS, AI_STACK_VIEWS } from './moduleViews';
import './aiStack.css';

const ModuleAiStackPanel = React.lazy(() => import('./ModuleAiStackPanel'));
const ModuleGraphPanel = React.lazy(() => import('./ModuleGraphPanel'));

/**
 * The module/AI Stack switch G2G puts beside a module's own view ("Library | AI Stack",
 * "List | Board | AI Stack"), applied to an HP Brain screen from outside it.
 *
 * WHY A FRAME AND NOT AN EDIT TO EIGHTEEN SCREENS. Every HP Brain screen owns its own
 * header, and threading a toggle through each would touch eighteen working screens for
 * one button. The frame sits directly above the screen instead, so the screens are
 * unchanged and cannot regress.
 *
 * The module view stays MOUNTED while the AI Stack is open (hidden, not unmounted), so
 * switching back returns to exactly the filters, selection and scroll the user left.
 *
 * Offered only to the roles that hold settings.manage, the same rule the API enforces;
 * for everyone else, and on screens without an AI Stack, this renders the screen alone.
 *
 * Phase 1 KG/CG adds a THIRD, independent toggle — Decentralized Knowledge
 * Graph — for the few views AI_STACK_GRAPH_VIEWS names (today: School
 * Capabilities only). It is its own pane, not a tab inside the AI Stack
 * panel: AI Stack configures a module's governance (report sources, policy
 * copy, agent bindings), which is a different question from "show a
 * capabilities-scoped graph browser here too".
 */
type OpenPane = 'module' | 'aiStack' | 'graph';

export function ModuleAiStackFrame({
  view,
  userRole,
  tenantId,
  children,
}: {
  view: string;
  userRole: string | null;
  /** Phase 1 KG/CG — only needed when this view also carries a Decentralized
   *  Knowledge Graph toggle (AI_STACK_GRAPH_VIEWS); GraphExplorer's API
   *  calls take tenantId explicitly, unlike ModuleAiStackPanel's own
   *  implicit-tenant profile fetch. */
  tenantId?: string;
  children: React.ReactNode;
}) {
  const entry = AI_STACK_VIEWS[view];
  const graphEntry = AI_STACK_GRAPH_VIEWS[view];
  const [open, setOpen] = React.useState<OpenPane>('module');

  if (!entry || !canUseAiStack(userRole)) return <>{children}</>;

  return (
    <>
      <div className="ais-toggle-bar">
        <div className="ais-toggle" role="group" aria-label={`${entry.label} view`}>
          <button type="button" className="ais-toggle-btn" aria-pressed={open === 'module'} onClick={() => setOpen('module')}>
            {entry.label}
          </button>
          <button type="button" className="ais-toggle-btn" aria-pressed={open === 'aiStack'} onClick={() => setOpen('aiStack')}>
            <Sparkles size={14} aria-hidden="true" />
            AI Stack
          </button>
          {graphEntry && tenantId && (
            <button type="button" className="ais-toggle-btn" aria-pressed={open === 'graph'} onClick={() => setOpen('graph')}>
              <GitBranch size={14} aria-hidden="true" />
              {graphEntry.label}
            </button>
          )}
        </div>
      </div>

      <div hidden={open !== 'module'}>{children}</div>

      {open === 'aiStack' && (
        <React.Suspense fallback={<Spinner label={`Loading the ${entry.label} AI Stack`} />}>
          <ModuleAiStackPanel moduleKey={entry.key} />
        </React.Suspense>
      )}

      {open === 'graph' && graphEntry && tenantId && (
        <React.Suspense fallback={<Spinner label={`Loading the ${graphEntry.label}`} />}>
          <ModuleGraphPanel tenantId={tenantId} view={view} />
        </React.Suspense>
      )}
    </>
  );
}
