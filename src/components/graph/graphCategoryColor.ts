import type { GraphNode } from './graphTypes';

/**
 * Node colour for the Knowledge Graph CANVAS ONLY — the one place this
 * screen is asked to depart from FAMILY_COLOR (the 5-bucket token palette
 * every other part of this screen keeps using unchanged: the legend, the
 * entity filter chips, search results, the detail panel). The reference
 * Knowledge Graph the user pointed at colours a node by its real label, not
 * by a coarse family — Signal, Evidence, Recommendation, Capability, Case
 * and Decision each get their own colour there, not one shared
 * "intelligence" colour — so this is a second, narrower lookup used only by
 * GraphOrbCanvas.tsx when drawing the orb view's nodes, edges and its own
 * Categories drawer.
 *
 * A group inherits the colour of the label it groups (groupOf), so a group
 * of Students reads the same colour a single Student would.
 */

export interface CategoryColor {
  key: string;
  label: string;
  hex: string;
}

const CATEGORY: Record<string, CategoryColor> = {
  organization: { key: 'organization', label: 'Organization', hex: '#3b82f6' }, // blue
  department: { key: 'department', label: 'Department', hex: '#2563eb' }, // deeper blue — same family, a shade apart
  person: { key: 'person', label: 'Person', hex: '#06b6d4' }, // cyan
  student: { key: 'student', label: 'Student', hex: '#14b8a6' }, // teal
  dataset: { key: 'dataset', label: 'Dataset', hex: '#8b5cf6' }, // violet
  signal: { key: 'signal', label: 'Signal', hex: '#f59e0b' }, // amber
  evidence: { key: 'evidence', label: 'Evidence', hex: '#ec4899' }, // pink
  recommendation: { key: 'recommendation', label: 'Recommendation', hex: '#22c55e' }, // green
  capability: { key: 'capability', label: 'Capability', hex: '#6366f1' }, // indigo
  case: { key: 'case', label: 'Case', hex: '#f43f5e' }, // rose
  decision: { key: 'decision', label: 'Decision', hex: '#a855f7' }, // purple
  other: { key: 'other', label: 'Other', hex: '#64748b' }, // slate — anything this screen does not yet name
};

const BY_LABEL: Record<string, string> = {
  Organization: 'organization',
  Department: 'department',
  Person: 'person',
  Student: 'student',
  Dataset: 'dataset',
  Signal: 'signal',
  Evidence: 'evidence',
  Recommendation: 'recommendation',
  Capability: 'capability',
  Case: 'case',
  Decision: 'decision',
};

export function categoryOf(node: Pick<GraphNode, 'label' | 'groupOf'>): CategoryColor {
  const effectiveLabel = node.label === 'Group' ? (node.groupOf ?? '') : node.label;
  const key = BY_LABEL[effectiveLabel];
  return CATEGORY[key ?? 'other'] ?? CATEGORY.other;
}

export function graphCategoryColor(node: Pick<GraphNode, 'label' | 'groupOf'>): string {
  return categoryOf(node).hex;
}

/** The distinct categories actually present, for the Categories drawer — never the full dictionary. */
export function categoriesPresent(nodes: Pick<GraphNode, 'label' | 'groupOf'>[]): CategoryColor[] {
  const seen = new Map<string, CategoryColor>();
  for (const node of nodes) {
    const c = categoryOf(node);
    if (!seen.has(c.key)) seen.set(c.key, c);
  }
  return [...seen.values()];
}

/** Mix a #rrggbb colour toward white (amount > 0) or black (amount < 0) — for the gradient's lighter/darker stops. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const target = amount >= 0 ? 255 : 0;
  const mix = (channel: number) => Math.round(channel + (target - channel) * Math.abs(amount));
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

/** Up to two initials, for the text a leaf/hub orb carries when it has no room for a name. */
export function initials(label?: string | null): string {
  return (
    String(label || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}
