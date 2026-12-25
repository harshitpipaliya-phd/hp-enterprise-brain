import type { NavigationItem } from '../../src/api/navigation';
import { deriveFromTree, breadcrumbsFor, type NavigationData } from '../../src/shell/navigationData';

/**
 * A TypeScript mirror of the backend's App\Domain\Navigation\NavigationDefaults,
 * used only to build a synchronous NavigationData fixture for tests — rendering
 * Sidebar/TopHeader/CommandPalette/PlatformServices no longer has a hardcoded,
 * synchronously-importable source, since that is exactly what moved to the
 * database. A test fixture mirroring seed data is normal; this is not a second
 * production source of truth.
 *
 * KEEP THIS IN STEP WITH NavigationDefaults.php. If a sidebar item or a role's
 * allow-list changes there, the pinned counts and lists below need the same
 * edit, or these tests will fail for the right reason.
 */

const SECTIONS = [
  { key: 'overview', label: 'Overview', collapsible: false },
  { key: 'foundation', label: 'Foundation', collapsible: false },
  { key: 'intelligence-loop', label: 'Intelligence Loop', collapsible: true },
  { key: 'analytics', label: 'Analytics', collapsible: true },
  { key: 'knowledge', label: 'Knowledge', collapsible: true },
  { key: 'automation', label: 'Automation', collapsible: true },
  { key: 'platform-services', label: 'Platform Services', collapsible: true },
  { key: 'account', label: 'Account', collapsible: false },
] as const;

const ITEMS = [
  { key: 'home', label: 'Organization', icon: 'CircleGauge', section: 'overview' },

  { key: 'departments', label: 'Departments', icon: 'FolderTree', section: 'foundation' },
  { key: 'people', label: 'People', icon: 'Users', section: 'foundation' },
  { key: 'capabilities', label: 'School Capabilities', icon: 'Target', section: 'foundation' },
  { key: 'coverage', label: 'Data Coverage', icon: 'ShieldCheck', section: 'foundation' },
  { key: 'ingestion', label: 'Ingestion', icon: 'Upload', section: 'foundation' },

  { key: 'signals', label: 'Signals', icon: 'Radio', section: 'intelligence-loop' },
  { key: 'evidence', label: 'Evidence', icon: 'FileSearch', section: 'intelligence-loop' },
  { key: 'deliberation', label: 'Deliberation', icon: 'Scale', section: 'intelligence-loop' },
  { key: 'workspace', label: 'Intelligence Workspace', icon: 'Brain', section: 'intelligence-loop' },
  { key: 'graphreason', label: 'Graph Reasoning', icon: 'Lightbulb', section: 'intelligence-loop' },
  { key: 'findings', label: 'Findings', icon: 'ClipboardCheck', section: 'intelligence-loop' },
  { key: 'executions', label: 'Execution Center', icon: 'Workflow', section: 'intelligence-loop' },

  { key: 'executive', label: 'Executive Dashboard', icon: 'Gauge', section: 'analytics' },
  { key: 'analytics', label: 'Decision Analytics', icon: 'ChartNoAxesColumn', section: 'analytics' },
  { key: 'decisionintel', label: 'Decision Intelligence', icon: 'TrendingUp', section: 'analytics' },
  { key: 'mentalmodels', label: 'Organizational Knowledge', icon: 'Notebook', section: 'analytics' },

  { key: 'graph', label: 'Graph Explorer', icon: 'Network', section: 'knowledge' },
  { key: 'kasbaexplorer', label: 'KASBA Explorer', icon: 'Layers', section: 'knowledge' },
  { key: 'enrichmentreview', label: 'Enrichment Review', icon: 'ShieldAlert', section: 'knowledge' },
  { key: 'relationshipdiscovery', label: 'Relationship Discovery', icon: 'Share2', section: 'knowledge' },
  { key: 'graphhealth', label: 'Health Monitoring', icon: 'HeartPulse', section: 'knowledge' },
  { key: 'knowledgelibrary', label: 'Knowledge Library', icon: 'Library', section: 'knowledge' },
  { key: 'memory', label: 'Memory', icon: 'Database', section: 'knowledge' },
  { key: 'aiassistant', label: 'AI Assistant', icon: 'Sparkles', section: 'knowledge' },
  { key: 'globalsearch', label: 'Global Search', icon: 'Search', section: 'knowledge' },
  { key: 'esolibrary', label: 'ESO Library', icon: 'Boxes', section: 'knowledge' },
  { key: 'personprofile', label: 'Person Profile (Cross-Product)', icon: 'Users', section: 'knowledge' },

  { key: 'agents', label: 'Agent Monitor', icon: 'Activity', section: 'automation' },
  { key: 'tasks', label: 'Task Orchestrator', icon: 'ListChecks', section: 'automation' },
  { key: 'policies', label: 'Policy Management', icon: 'ShieldCheck', section: 'automation' },

  { key: 'rbac', label: 'RBAC', icon: 'KeyRound', section: 'platform-services' },
  { key: 'workflow', label: 'Workflow', icon: 'Route', section: 'platform-services' },
  { key: 'notifications', label: 'Notification', icon: 'Bell', section: 'platform-services' },
  { key: 'scheduler', label: 'Scheduler', icon: 'CalendarClock', section: 'platform-services' },
  { key: 'documents', label: 'Document', icon: 'FileText', section: 'platform-services' },
  { key: 'integrations', label: 'Integration', icon: 'Plug', section: 'platform-services' },
  { key: 'audit', label: 'Audit', icon: 'ClipboardCheck', section: 'platform-services' },
  { key: 'eventbus', label: 'Event Bus', icon: 'Waypoints', section: 'platform-services' },

  { key: 'settings', label: 'Settings', icon: 'Settings', section: 'account' },
] as const;

const ALL_ITEM_KEYS = ITEMS.map((i) => i.key);

const ROLE_VIEWS: Record<string, readonly string[]> = {
  admin: ALL_ITEM_KEYS,

  tenant_admin: [
    'home', 'departments', 'people', 'capabilities', 'ingestion', 'coverage',
    'signals', 'evidence', 'graphreason', 'findings', 'deliberation', 'memory', 'workspace', 'executions',
    'executive', 'analytics', 'decisionintel', 'mentalmodels', 'graph',
    'kasbaexplorer', 'enrichmentreview', 'relationshipdiscovery', 'graphhealth',
    'aiassistant', 'globalsearch', 'knowledgelibrary', 'esolibrary', 'tasks',
    'policies', 'settings',
    'rbac', 'workflow', 'notifications', 'scheduler', 'documents', 'integrations', 'audit', 'eventbus',
  ],

  manager: [
    'home', 'departments', 'people', 'capabilities',
    'signals', 'evidence', 'graphreason', 'findings', 'deliberation', 'workspace', 'executions',
    'executive', 'analytics', 'decisionintel', 'tasks', 'settings',
    'workflow', 'notifications',
    'enrichmentreview', 'relationshipdiscovery', 'graphhealth',
  ],

  analyst: [
    'home', 'departments', 'people', 'capabilities',
    'signals', 'evidence', 'graphreason', 'findings', 'deliberation', 'memory', 'workspace', 'analytics',
    'decisionintel', 'mentalmodels', 'graph', 'aiassistant', 'knowledgelibrary',
    'settings', 'notifications',
    'enrichmentreview', 'relationshipdiscovery', 'graphhealth',
  ],

  viewer: [
    'home', 'departments', 'people', 'capabilities',
    'executive', 'analytics', 'decisionintel', 'graph', 'aiassistant', 'settings',
    'notifications',
  ],

  member: ['home', 'settings'],
};

let idCounter = 0;
const nextId = () => `fixture-${idCounter++}`;

/** The nested section/item tree NavigationController would return for this role — unknown roles fall back to 'member', same as the real API default. */
export function buildNavTree(role: string | null): NavigationItem[] {
  const allowed = new Set(ROLE_VIEWS[role ?? ''] ?? ROLE_VIEWS.member);
  const tree: NavigationItem[] = [];

  for (const section of SECTIONS) {
    const children: NavigationItem[] = ITEMS
      .filter((item) => item.section === section.key && allowed.has(item.key))
      .map((item) => ({
        id: nextId(),
        label: item.label,
        icon: item.icon,
        route: item.key,
        requires_org: true,
      }));

    if (children.length === 0) continue;

    tree.push({
      id: nextId(),
      label: section.label,
      is_collapsible: section.collapsible,
      children,
    });
  }

  return tree;
}

/** A fully-resolved NavigationData value, as if useNavigationFetch had already settled, for wrapping a render in NavigationDataContext.Provider. */
export function buildNavigationData(role: string | null): NavigationData {
  const tree = buildNavTree(role);
  const { viewMeta, navViews, platformServices } = deriveFromTree(tree);

  return {
    loading: false,
    tree,
    navViews,
    viewMeta,
    platformServices,
    breadcrumbsFor: (view, orgName) => breadcrumbsFor(view, viewMeta, orgName),
  };
}
