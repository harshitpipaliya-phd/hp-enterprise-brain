import React from 'react';
import {
  Activity, Bell, Boxes, Brain, Building2, CalendarClock, ChartNoAxesColumn,
  Circle, CircleGauge, ClipboardCheck, Database, FileSearch, FileText, FolderSearch, FolderTree,
  Gauge, HeartPulse, KeyRound, Layers, Library, Lightbulb, ListChecks, Network, Notebook, Plug, Radio,
  Route, Scale, Search, Settings, Share2, ShieldAlert, ShieldCheck, Sparkles, Target, TrendingUp, Upload,
  Users, Waypoints, Workflow,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { View } from '../App';
import { listNavigation } from '../api/navigation';
import type { NavigationItem } from '../api/navigation';
import { defaultNavTree } from './defaultNavigation';

/**
 * The sidebar's menu/submenu content now lives in hpbrain_navigation_items,
 * served through GET /navigation/{tenantId}. This file replaces what used to
 * be hardcoded here as VIEW_META + roleAccess.ts's allow-lists:
 *
 * - Section and item labels, icons, order and role visibility come from the
 *   fetch below (useNavigationFetch), already scoped to the caller's role by
 *   NavigationController — there is no second, client-side role filter to
 *   keep in step with it.
 * - A short list of screens that are reached by a button elsewhere rather
 *   than from any menu (HIDDEN_VIEW_META below) stays hand-maintained, because
 *   they were never sidebar content and the database migration was scoped to
 *   menus and submenus, not every breadcrumb-only route.
 */

export interface ViewMeta {
  label: string;
  section: string;
  icon: LucideIcon;
  requiresOrg: boolean;
  /** Platform Services' page header is the only place this renders today. */
  description?: string;
  /** For a breadcrumb trail deeper than section -> screen. */
  parent?: View;
}

export interface CrumbSpec {
  label: string;
  /** Absent on the final crumb and on section headings, which go nowhere. */
  view?: View;
}

const ICONS: Record<string, LucideIcon> = {
  Activity, Bell, Boxes, Brain, Building2, CalendarClock, ChartNoAxesColumn,
  CircleGauge, ClipboardCheck, Database, FileSearch, FileText, FolderSearch, FolderTree,
  Gauge, HeartPulse, KeyRound, Layers, Library, Lightbulb, ListChecks, Network, Notebook, Plug, Radio,
  Route, Scale, Search, Settings, Share2, ShieldAlert, ShieldCheck, Sparkles, Target, TrendingUp, Upload,
  Users, Waypoints, Workflow,
};

/** An icon name the database does not recognise falls back to this rather than crashing the sidebar. */
export function resolveIcon(name?: string | null): LucideIcon {
  return (name && ICONS[name]) || Circle;
}

/**
 * Screens reached from somewhere other than a menu — a button on another
 * screen, the account menu, or a persisted/legacy session — so they carry
 * breadcrumb metadata but were never a sidebar row.
 */
const HIDDEN_VIEW_META: Record<string, ViewMeta> = {
  commandcenter: { label: 'Organization', section: 'Overview', icon: CircleGauge, requiresOrg: true },
  list: { label: 'Organizations', section: 'Foundation', icon: Building2, requiresOrg: false },
  create: { label: 'New Organization', section: 'Foundation', icon: Building2, requiresOrg: false, parent: 'list' },
  edit: { label: 'Edit Organization', section: 'Foundation', icon: Building2, requiresOrg: true, parent: 'list' },
  details: { label: 'Organization', section: 'Overview', icon: CircleGauge, requiresOrg: true },
  archive: { label: 'Archive Organization', section: 'Foundation', icon: Building2, requiresOrg: true, parent: 'list' },
  cases: { label: 'Cases', section: 'Intelligence Loop', icon: FolderSearch, requiresOrg: true },
  signalchain: { label: 'Signal Chain', section: 'Intelligence Loop', icon: Workflow, requiresOrg: true, parent: 'signals' },
  search: { label: 'AI Assistant', section: 'Knowledge', icon: Sparkles, requiresOrg: true },
  copilot: { label: 'AI Assistant', section: 'Knowledge', icon: Sparkles, requiresOrg: true },
  aiworkspace: { label: 'AI Assistant', section: 'Knowledge', icon: Sparkles, requiresOrg: true },
  ai: { label: 'AI & Intelligence', section: 'Account', icon: Sparkles, requiresOrg: true },
};

/**
 * AI & Intelligence is reached from the account menu, not a sidebar row, so
 * it was never a nav item and carries no role_key rows in the database. In
 * roleAccess.ts it was only ever granted to TENANT_ADMIN's allow-list (plus
 * 'admin', which saw every declared view) — reproduced directly rather than
 * invented, since this is a product decision this migration did not revisit.
 */
export function canOpenAiConsole(role: string | null): boolean {
  return role === 'admin' || role === 'tenant_admin';
}

export function breadcrumbsFor(view: View, viewMeta: Record<string, ViewMeta>, orgName?: string): CrumbSpec[] {
  const meta = viewMeta[view];
  if (!meta) return [{ label: 'Home' }];

  const trail: CrumbSpec[] = [{ label: 'Home', view: 'home' }];

  if (orgName && meta.requiresOrg) trail.push({ label: orgName, view: 'home' });

  trail.push({ label: meta.section });

  if (meta.parent && meta.parent !== view) {
    const parentMeta = viewMeta[meta.parent];
    if (parentMeta) trail.push({ label: parentMeta.label, view: meta.parent });
  }

  trail.push({ label: meta.label });

  return trail;
}

export interface NavigationData {
  loading: boolean;
  /** Section nodes with their visible children, already scoped to the caller's role by the API. */
  tree: NavigationItem[];
  /** Every sidebar-reachable view for the current role, in menu order. */
  navViews: View[];
  /** Every view the server grants this role, including ones this app keeps off the menu. */
  allViews: View[];
  /** label/section/icon/requiresOrg for every view this session may need a breadcrumb for, menu item or not. */
  viewMeta: Record<string, ViewMeta>;
  /** The Platform Services section's children, in menu order — the account menu's tile grid draws from this. */
  platformServices: View[];
  breadcrumbsFor(view: View, orgName?: string): CrumbSpec[];
}

/*
  Menu choices made in this app on top of the stored menu. The rows stay in the
  database as they are: a screen listed here keeps its breadcrumb and still opens,
  it is only left out of the sidebar and the command palette.
*/
const OFF_MENU_SECTIONS = ['Automation', 'Platform Services'];
// 'coverage' was already off-menu before 2026-12-26's ScreenLibraryFrame/default-nav-tree
// commit (5df0b17). That same commit also added graphhealth/enrichmentreview/
// relationshipdiscovery/globalsearch/aiassistant here — with no button or other screen
// anywhere that still navigates to them, that silently removed Engines 4/5/6
// (Enrichment Review, Relationship Discovery, Health Monitoring) and the AI Assistant/
// Global Search screens from the sidebar and the command palette entirely. Restored.
const OFF_MENU_VIEWS = ['coverage'];
const RELABEL: Record<string, string> = { 'School Capabilities': 'Capabilities' };

export function deriveFromTree(stored: NavigationItem[]): Pick<NavigationData, 'tree' | 'viewMeta' | 'navViews' | 'allViews' | 'platformServices'> {
  const viewMeta: Record<string, ViewMeta> = { ...HIDDEN_VIEW_META };
  const navViews: View[] = [];
  const allViews: View[] = [];
  const tree: NavigationItem[] = [];
  let platformServices: View[] = [];

  for (const section of stored) {
    const children = (section.children ?? []).map((c) => ({ ...c, label: RELABEL[c.label] ?? c.label }));
    const shown = OFF_MENU_SECTIONS.includes(section.label)
      ? []
      : children.filter((c) => !OFF_MENU_VIEWS.includes(c.route as string));
    tree.push({ ...section, children: shown });

    for (const item of children) {
      const view = item.route as View;
      if (!view) continue;

      viewMeta[view] = {
        label: item.label,
        section: section.label,
        icon: resolveIcon(item.icon),
        requiresOrg: item.requires_org ?? true,
        description: item.description,
      };
      allViews.push(view);
      if (shown.some((c) => c.route === view)) navViews.push(view);
    }

    if (section.label === 'Platform Services') {
      platformServices = children.map((c) => c.route as View).filter(Boolean);
    }
  }

  return { tree, viewMeta, navViews, allViews, platformServices };
}

const EMPTY_DATA: NavigationData = {
  loading: true,
  tree: [],
  navViews: [],
  allViews: [],
  viewMeta: HIDDEN_VIEW_META,
  platformServices: [],
  breadcrumbsFor: (view, orgName) => breadcrumbsFor(view, HIDDEN_VIEW_META, orgName),
};

export const NavigationDataContext = React.createContext<NavigationData>(EMPTY_DATA);

export function useNavigationData(): NavigationData {
  return React.useContext(NavigationDataContext);
}

/**
 * Fetches the role-scoped menu tree for this tenant and derives the lookups
 * Sidebar, the breadcrumb trail, the command palette and Platform Services
 * each need from it. Call this once (in AuthenticatedApp) and pass the result
 * down via NavigationDataContext — it is not meant to be called per consumer.
 */
export function useNavigationFetch(tenantId: string | null, roleKey: string | null): NavigationData {
  const [tree, setTree] = React.useState<NavigationItem[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!tenantId) {
      setTree([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    listNavigation(tenantId, undefined, roleKey ?? 'member')
      .then((data) => {
        if (!cancelled) setTree(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setTree([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tenantId, roleKey]);

  return React.useMemo(() => {
    // No menu from the server (request failed or nothing stored): use the built-in one.
    const derived = deriveFromTree(!loading && tree.length === 0 ? defaultNavTree(roleKey) : tree);
    const { viewMeta, navViews, allViews, platformServices } = derived;
    return {
      loading,
      tree: derived.tree,
      navViews,
      allViews,
      viewMeta,
      platformServices,
      breadcrumbsFor: (view: View, orgName?: string) => breadcrumbsFor(view, viewMeta, orgName),
    };
  }, [tree, loading, roleKey]);
}
