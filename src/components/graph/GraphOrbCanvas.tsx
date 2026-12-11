import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Loader2, Maximize2, Minimize2, Moon, Scan, Search, Shuffle, Sun, X } from 'lucide-react';
import type { GraphEdge, GraphNode } from './graphTypes';
import { categoriesPresent, categoryOf, initials, shade, type CategoryColor } from './graphCategoryColor';
import { tick, type SimLink, type SimNode } from './forceSimulation';

/**
 * The Knowledge Graph's "Graph View" — a physics-driven, glowing-orb canvas
 * matching the reference the user pointed at (first a screenshot, then a
 * recording of it actually working): K-12 LMS+PAL's own Knowledge Graph
 * canvas. Everything on this screen that used to come from a still,
 * deterministic BFS layout (GraphCanvas.tsx, which now draws only the
 * Intelligence Flow view) is replaced here by a continuous force
 * simulation — nodes repel, edges pull, drag pins a node in place, and a
 * double-click releases it.
 *
 * FOCUS IS AN EGO NETWORK, NOT A ROOT-TO-NODE PATH. Clicking a node makes it
 * the new focus: that node and its DIRECT neighbours stay bright, the
 * viewport glides and zooms to centre on it, and everything else fades —
 * this replaces the flow view's "whole chain from the organization" highlight
 * with the reference's own "what touches THIS, right now" model, because
 * that is the behaviour the reference recording actually shows on every
 * click, not just on an explicit "Focus" command.
 *
 * SELECTING AND EXPANDING STAY TWO SEPARATE ACTIONS, deliberately unlike the
 * reference (which folds both into one click): this screen already has a
 * clean select/expand/collapse state machine in GraphExplorer — its own
 * busy indicator, its own subtree-pruning collapse — and splitting a single
 * click into "select" (anywhere on the node) and "expand or collapse" (the
 * node's own +/− badge) keeps that machine exactly as it was rather than
 * conflating two already-working actions into a new combined one.
 */

export interface GraphOrbCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  rootKey: string | null;
  selectedKey: string | null;
  /** From the existing family/edge filters — unioned with this view's own focus-dimming. */
  dimmedKeys: Set<string>;
  expandedKeys: Set<string>;
  busyKey: string | null;
  onSelect: (node: GraphNode) => void;
  onExpand: (node: GraphNode) => void;
  onCollapse: (node: GraphNode) => void;
  onClearFocus: () => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  expandAllBusy: boolean;
  /** Bumped by the screen to request a re-fit (after load, or "Fit"). */
  fitToken: number;
  /** Bumped by the screen's "Focus selected node" command. */
  focusToken?: number;
  organizationName?: string;
}

type Kind = 'root' | 'hub' | 'leaf';
type Theme = 'light' | 'dark';

/** Diameter, charge and link length by a node's structural importance — the
 *  same three-tier idea the reference's own physics uses (centre/hub/leaf),
 *  built here off this screen's existing notion of importance (the root, an
 *  aggregate or a Department/Dataset hub, or an ordinary leaf) rather than a
 *  fixed per-entity-type table, since this surface spans every label the
 *  graph has. */
const SIZE: Record<Kind, number> = { root: 76, hub: 52, leaf: 38 };
const CHARGE: Record<Kind, number> = { root: 1500, hub: 700, leaf: 220 };
const LINK_LENGTH: Record<Kind, number> = { root: 230, hub: 130, leaf: 95 };

const SURFACE: Record<Theme, {
  canvas: string; grid: string; panel: string; panelBorder: string; text: string; sub: string;
}> = {
  light: {
    canvas: 'radial-gradient(ellipse at 50% 42%, #ffffff 0%, #f8fafc 55%, #e2e8f0 100%)',
    grid: 'rgba(148,163,184,.22)',
    panel: 'rgba(255,255,255,.92)',
    panelBorder: 'rgba(15,23,42,.12)',
    text: '#0f172a',
    sub: '#475569',
  },
  dark: {
    canvas: 'radial-gradient(ellipse at 50% 45%, #14245a 0%, #0a1230 45%, #050914 100%)',
    grid: 'rgba(148,163,184,.16)',
    panel: 'rgba(10,18,48,.78)',
    panelBorder: 'rgba(255,255,255,.16)',
    text: '#f1f5f9',
    sub: '#94a3b8',
  },
};

interface View { x: number; y: number; k: number }

type Tooltip =
  | { kind: 'node'; x: number; y: number; node: GraphNode }
  | { kind: 'edge'; x: number; y: number; edge: GraphEdge; source: GraphNode | undefined; target: GraphNode | undefined };

const gradientId = (hex: string) => `gx-orb-grad-${hex.slice(1)}`;

export function GraphOrbCanvas({
  nodes, edges, rootKey, selectedKey, dimmedKeys, expandedKeys, busyKey,
  onSelect, onExpand, onCollapse, onClearFocus, onExpandAll, onCollapseAll, expandAllBusy,
  fitToken, focusToken = 0, organizationName,
}: GraphOrbCanvasProps) {
  // Opens in the app's own theme, the same first-open state the other three
  // drawing modes get. This canvas has no CSS tokens to inherit that from, so
  // it reads the theme attribute once at mount; a light island inside the dark
  // app looked like a rendering fault. Its sun/moon button still switches it.
  const [theme, setTheme] = useState<Theme>(() => (
    typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
  ));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hiddenCategories, setHiddenCategories] = useState<string[]>([]);
  const [showCategories, setShowCategories] = useState(false);
  const [term, setTerm] = useState('');
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const [positions, setPositions] = useState<Map<string, { x: number; y: number }>>(new Map());
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 0.8 });
  const [gliding, setGliding] = useState(false);
  const [pinned, setPinned] = useState<Set<string>>(new Set());

  const stageRef = useRef<HTMLDivElement | null>(null);
  const fitRef = useRef(-1);
  const focusRef = useRef(0);
  const sim = useRef<Map<string, SimNode>>(new Map());
  const links = useRef<SimLink[]>([]);
  const alpha = useRef(0);
  const dragging = useRef(false);
  const raf = useRef<number | null>(null);
  const viewRef = useRef<View>(view);
  const glideTimer = useRef<number | null>(null);
  const previousSelectedRef = useRef<string | null>(null);

  useEffect(() => { viewRef.current = view; }, [view]);

  const s = SURFACE[theme];
  const dark = theme === 'dark';

  const nodeByKey = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);
  const categories = useMemo(() => categoriesPresent(nodes), [nodes]);

  const visibleNodes = useMemo(
    () => nodes.filter((n) => !hiddenCategories.includes(categoryOf(n).key)),
    [nodes, hiddenCategories],
  );
  const visibleKeys = useMemo(() => new Set(visibleNodes.map((n) => n.key)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => edges.filter((e) => visibleKeys.has(e.from) && visibleKeys.has(e.to)),
    [edges, visibleKeys],
  );

  const kindOf = useCallback((node: GraphNode): Kind => {
    if (node.key === rootKey) return 'root';
    if (node.kind === 'group' || node.label === 'Department' || node.label === 'Dataset') return 'hub';
    return 'leaf';
  }, [rootKey]);

  const config = useMemo(() => ({
    size: (kind: string) => SIZE[kind as Kind] ?? SIZE.leaf,
    charge: (kind: string) => CHARGE[kind as Kind] ?? CHARGE.leaf,
  }), []);

  /* Keep the simulation in step with what's visible: a new node appears next
     to the neighbour it came from, a gone node leaves, links are rebuilt, and
     energy is pumped up so the picture rearranges. */
  useEffect(() => {
    const map = sim.current;
    const keep = new Set(visibleNodes.map((n) => n.key));
    for (const key of [...map.keys()]) if (!keep.has(key)) map.delete(key);

    const parentPos = (node: GraphNode): { x: number; y: number } => {
      const edge = visibleEdges.find((e) => e.to === node.key || e.from === node.key);
      if (!edge) return { x: 0, y: 0 };
      const otherKey = edge.to === node.key ? edge.from : edge.to;
      const parent = map.get(otherKey);
      return parent ? { x: parent.x, y: parent.y } : { x: 0, y: 0 };
    };

    for (const node of visibleNodes) {
      if (map.has(node.key)) continue;
      let { x, y } = node.key === rootKey ? { x: 0, y: 0 } : parentPos(node);
      const angle = Math.random() * Math.PI * 2;
      x += Math.cos(angle) * 90;
      y += Math.sin(angle) * 90;
      map.set(node.key, {
        id: node.key, kind: kindOf(node), x, y, vx: 0, vy: 0,
        fx: node.key === rootKey ? 0 : null, fy: node.key === rootKey ? 0 : null,
      });
    }
    // A node's kind can change as it expands (a leaf can turn into a hub).
    for (const node of visibleNodes) {
      const existing = map.get(node.key);
      if (existing) existing.kind = kindOf(node);
    }

    const degree = new Map<string, number>();
    for (const e of visibleEdges) {
      degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
      degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
    }
    links.current = visibleEdges.map((e) => {
      const sourceKind = map.get(e.from)?.kind ?? 'leaf';
      const length = LINK_LENGTH[sourceKind as Kind] ?? LINK_LENGTH.leaf;
      const weight = Math.min(0.3, 1 / Math.min(degree.get(e.from) ?? 1, degree.get(e.to) ?? 1));
      return { a: e.from, b: e.to, length, strength: weight };
    });

    for (const node of map.values()) {
      if (pinned.has(node.id) && node.fx === null) {
        node.fx = node.x;
        node.fy = node.y;
      }
    }
    alpha.current = Math.max(alpha.current, 0.9);
    setPositions(new Map([...map].map(([key, node]) => [key, { x: node.x, y: node.y }])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleNodes, visibleEdges, rootKey, pinned]);

  // The animation loop runs only while there is energy to burn.
  useEffect(() => {
    const step = () => {
      if (dragging.current) alpha.current = Math.max(alpha.current, 0.3);
      if (alpha.current > 0.012) {
        tick(sim.current, links.current, alpha.current, config);
        alpha.current *= 0.986;
        setPositions(new Map([...sim.current].map(([key, node]) => [key, { x: node.x, y: node.y }])));
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => { if (raf.current !== null) cancelAnimationFrame(raf.current); };
  }, [config]);

  const fit = useCallback((padding = 90) => {
    const box = stageRef.current?.getBoundingClientRect();
    const simNodes = [...sim.current.values()];
    if (!box || simNodes.length === 0) return;
    let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
    for (const n of simNodes) {
      const r = config.size(n.kind) / 2 + 24;
      minX = Math.min(minX, n.x - r);
      maxX = Math.max(maxX, n.x + r);
      minY = Math.min(minY, n.y - r);
      maxY = Math.max(maxY, n.y + r);
    }
    const k = Math.max(0.15, Math.min(1.3, Math.min((box.width - padding) / (maxX - minX), (box.height - padding) / (maxY - minY))));
    setGliding(true);
    setView({ k, x: box.width / 2 - ((minX + maxX) / 2) * k, y: box.height / 2 - ((minY + maxY) / 2) * k });
    if (glideTimer.current !== null) window.clearTimeout(glideTimer.current);
    glideTimer.current = window.setTimeout(() => setGliding(false), 750);
  }, [config]);

  useEffect(() => {
    const timer = window.setTimeout(() => fit(), 900);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleNodes.length]);

  useEffect(() => {
    if (fitToken === fitRef.current) return;
    fitRef.current = fitToken;
    fit();
  }, [fitToken, fit]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = el.getBoundingClientRect();
      const mx = event.clientX - box.left;
      const my = event.clientY - box.top;
      setGliding(false);
      setView((current) => {
        const k = Math.max(0.12, Math.min(2.6, current.k * Math.exp(-event.deltaY * 0.0015)));
        return { k, x: mx - ((mx - current.x) * k) / current.k, y: my - ((my - current.y) * k) / current.k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const connectedToSelection = useMemo(() => {
    if (!selectedKey) return null;
    const set = new Set<string>([selectedKey]);
    for (const e of visibleEdges) {
      if (e.from === selectedKey) set.add(e.to);
      if (e.to === selectedKey) set.add(e.from);
    }
    return set;
  }, [selectedKey, visibleEdges]);

  // Focus glides and zooms the viewport to the selected node; clearing it glides back to fit.
  useEffect(() => {
    if (selectedKey && selectedKey !== previousSelectedRef.current) {
      const node = sim.current.get(selectedKey);
      const box = stageRef.current?.getBoundingClientRect();
      if (node && box) {
        const k = Math.max(0.8, Math.min(1.35, viewRef.current.k < 0.8 ? 1.05 : viewRef.current.k));
        setGliding(true);
        setView({ x: box.width / 2 - node.x * k, y: box.height / 2 - node.y * k, k });
        if (glideTimer.current !== null) window.clearTimeout(glideTimer.current);
        glideTimer.current = window.setTimeout(() => setGliding(false), 750);
      }
    } else if (!selectedKey && previousSelectedRef.current) {
      fit();
    }
    previousSelectedRef.current = selectedKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  useEffect(() => {
    if (focusToken === focusRef.current) return;
    focusRef.current = focusToken;
    if (!selectedKey) return;
    const node = sim.current.get(selectedKey);
    const box = stageRef.current?.getBoundingClientRect();
    if (!node || !box) return;
    setGliding(true);
    setView({ x: box.width / 2 - node.x * viewRef.current.k, y: box.height / 2 - node.y * viewRef.current.k, k: viewRef.current.k });
    if (glideTimer.current !== null) window.clearTimeout(glideTimer.current);
    glideTimer.current = window.setTimeout(() => setGliding(false), 750);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusToken]);

  const worldPoint = (clientX: number, clientY: number) => {
    const box = stageRef.current?.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - (box?.left ?? 0) - v.x) / v.k, y: (clientY - (box?.top ?? 0) - v.y) / v.k };
  };

  const release = (key: string) => {
    const node = sim.current.get(key);
    if (node) { node.fx = null; node.fy = null; }
    setPinned((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    alpha.current = Math.max(alpha.current, 0.7);
  };

  const onNodePointerDown = (event: ReactPointerEvent, node: GraphNode) => {
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    const start = sim.current.get(node.key);
    const grab = start
      ? { dx: start.x - worldPoint(startX, startY).x, dy: start.y - worldPoint(startX, startY).y }
      : { dx: 0, dy: 0 };
    let moved = false;
    setGliding(false);

    const move = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) < 4) return;
      moved = true;
      dragging.current = true;
      const target = sim.current.get(node.key);
      if (!target) return;
      const point = worldPoint(e.clientX, e.clientY);
      target.fx = point.x + grab.dx;
      target.fy = point.y + grab.dy;
      target.x = target.fx;
      target.y = target.fy;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      dragging.current = false;
      if (moved) {
        if (node.key !== rootKey) setPinned((current) => (current.has(node.key) ? current : new Set(current).add(node.key)));
        return;
      }
      onSelect(node);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onBackgroundPointerDown = (event: ReactPointerEvent) => {
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = viewRef.current;
    let moved = false;
    setGliding(false);
    const move = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) < 4) return;
      moved = true;
      setView({ ...origin, x: origin.x + e.clientX - startX, y: origin.y + e.clientY - startY });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!moved) onClearFocus();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onBadgeClick = (event: React.MouseEvent, node: GraphNode) => {
    event.stopPropagation();
    if (busyKey === node.key) return;
    if (expandedKeys.has(node.key)) onCollapse(node); else onExpand(node);
  };

  const reshuffle = () => {
    for (const node of sim.current.values()) {
      if (node.id === rootKey) continue;
      node.fx = null;
      node.fy = null;
      node.x += (Math.random() - 0.5) * 140;
      node.y += (Math.random() - 0.5) * 140;
    }
    setPinned(new Set());
    alpha.current = 1;
    window.setTimeout(() => fit(), 1300);
  };

  const toggleCategory = (key: string) =>
    setHiddenCategories((current) => (current.includes(key) ? current.filter((v) => v !== key) : [...current, key]));

  const needle = term.trim().toLowerCase();
  const matches = (n: GraphNode) => needle !== '' && n.title.toLowerCase().includes(needle);
  const palette = useMemo(() => [...new Set(categories.map((c) => c.hex))], [categories]);
  const showNames = view.k > 0.75;

  const pillClass = 'gx-orbbar__pill';
  const iconClass = 'gx-orbbar__icon';

  return (
    <div
      className={`gx-orbstage${isFullscreen ? ' gx-orbstage--full' : ''}`}
      style={{ background: s.canvas, borderColor: s.panelBorder }}
      ref={stageRef}
    >
      <svg className="gx-orbstage__svg" onPointerDown={onBackgroundPointerDown}>
        <defs>
          {palette.map((hex) => (
            <radialGradient key={hex} id={gradientId(hex)} cx="32%" cy="26%" r="80%">
              <stop offset="0%" stopColor={shade(hex, 0.55)} />
              <stop offset="45%" stopColor={hex} />
              <stop offset="100%" stopColor={shade(hex, -0.38)} />
            </radialGradient>
          ))}
          <filter id="gx-orb-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
        </defs>

        <pattern id="gx-orb-grid" width={32 * view.k} height={32 * view.k} patternUnits="userSpaceOnUse" x={view.x} y={view.y}>
          <circle cx={1.2} cy={1.2} r={1.2} fill={s.grid} />
        </pattern>
        <rect width="100%" height="100%" fill="url(#gx-orb-grid)" />

        <g style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
          transformOrigin: '0 0',
          transition: gliding ? 'transform .7s cubic-bezier(.22,.8,.3,1)' : 'none',
        }}
        >
          {visibleEdges.map((edge) => {
            const a = positions.get(edge.from);
            const b = positions.get(edge.to);
            const target = nodeByKey.get(edge.to);
            const source = nodeByKey.get(edge.from);
            if (!a || !b || !target || !source) return null;

            const color = categoryOf(target).hex;
            const touchesSelection = selectedKey !== null && (edge.from === selectedKey || edge.to === selectedKey);
            const core = source.key === rootKey;
            const hot = touchesSelection;
            const filterDimmed = dimmedKeys.has(edge.from) || dimmedKeys.has(edge.to);
            const focusDimmed = selectedKey !== null && !hot;
            const dimmed = filterDimmed || focusDimmed;
            const width = (core ? 3.4 : 2.6) + (hot ? 1.2 : 0);

            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            const bend = Math.min(36, Math.hypot(b.x - a.x, b.y - a.y) * 0.12);
            const nx = -(b.y - a.y);
            const ny = b.x - a.x;
            const nl = Math.hypot(nx, ny) || 1;
            const d = `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${(mx + (nx / nl) * bend).toFixed(1)},${(my + (ny / nl) * bend).toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;

            return (
              <path
                key={edge.id}
                d={d}
                fill="none"
                stroke={color}
                strokeWidth={width}
                strokeLinecap="round"
                strokeDasharray={`${(width * 1.3).toFixed(1)} ${(width * 2.4).toFixed(1)}`}
                opacity={dimmed ? 0.14 : core || hot ? 0.98 : 0.8}
                onPointerEnter={(event) => setTooltip({ kind: 'edge', x: event.clientX, y: event.clientY, edge, source, target })}
                onPointerMove={(event) => setTooltip((current) => (current?.kind === 'edge' && current.edge.id === edge.id ? { ...current, x: event.clientX, y: event.clientY } : current))}
                onPointerLeave={() => setTooltip((current) => (current?.kind === 'edge' ? null : current))}
                style={{
                  cursor: 'default',
                  transition: 'opacity 220ms ease, stroke-width 220ms ease',
                  animation: `gx-edge-flow ${hot ? 0.6 : core ? 0.9 : 1.2}s linear infinite`,
                  filter: hot || core ? `drop-shadow(0 0 4px ${color})` : undefined,
                }}
              />
            );
          })}

          {visibleNodes.map((node) => {
            const at = positions.get(node.key);
            if (!at) return null;

            const kind = kindOf(node);
            const r = SIZE[kind] / 2;
            const color = categoryOf(node).hex;
            const isGroup = node.kind === 'group';
            const isRoot = node.key === rootKey;
            const isSelected = node.key === selectedKey;
            const isConnected = Boolean(connectedToSelection && !isSelected && connectedToSelection.has(node.key));
            const searchDimmed = needle !== '' && !matches(node) && kind === 'leaf';
            const focusDimmed = Boolean(connectedToSelection && !connectedToSelection.has(node.key));
            const filterDimmed = dimmedKeys.has(node.key);
            const dim = searchDimmed || focusDimmed || filterDimmed;
            const lit = isSelected || isConnected || matches(node);
            const expanded = expandedKeys.has(node.key);
            const busy = busyKey === node.key;
            const title = isRoot ? (organizationName?.trim() || node.title) : node.title;
            const showLabel = isRoot ? false : (showNames || lit || kind === 'hub');

            return (
              <g
                key={node.key}
                transform={`translate(${at.x.toFixed(1)},${at.y.toFixed(1)})`}
                opacity={dim ? 0.28 : 1}
                style={{ cursor: 'grab', transition: 'opacity 220ms ease, transform 220ms ease' }}
                onPointerDown={(event) => onNodePointerDown(event, node)}
                onDoubleClick={() => release(node.key)}
                onPointerEnter={(event) => setTooltip({ kind: 'node', x: event.clientX, y: event.clientY, node })}
                onPointerMove={(event) => setTooltip((current) => (current?.kind === 'node' && current.node.key === node.key ? { ...current, x: event.clientX, y: event.clientY } : current))}
                onPointerLeave={() => setTooltip((current) => (current?.kind === 'node' ? null : current))}
              >
                <circle
                  className={`gx-orb__glow${isRoot ? ' gx-orb__glow--pulse' : ''}`}
                  r={r + 12}
                  fill={color}
                  opacity={isRoot ? undefined : (isSelected ? 0.7 : lit ? 0.5 : isGroup ? 0.18 : 0.3)}
                  filter="url(#gx-orb-glow)"
                />

                <circle
                  className="gx-orb__body"
                  r={r}
                  fill={isGroup ? color : `url(#${gradientId(color)})`}
                  fillOpacity={isGroup ? 0.18 : 1}
                  stroke={isSelected || lit ? '#fff' : 'rgba(255,255,255,.55)'}
                  strokeWidth={isSelected ? 4 : lit ? 2.6 : 1.6}
                  strokeDasharray={isGroup ? '5 4' : undefined}
                />

                {!isGroup && <ellipse className="gx-orb__sheen" cx={-r * 0.28} cy={-r * 0.42} rx={r * 0.5} ry={r * 0.26} />}

                {isGroup && node.count !== null && node.count !== undefined ? (
                  <text className="gx-orb__text" dy="4">{compact(node.count)}</text>
                ) : isRoot ? (
                  <>
                    <text className="gx-orb__title" y={-4}>{truncate(title, 15)}</text>
                    <text className="gx-orb__kicker" y={14}>{node.label}</text>
                  </>
                ) : (
                  <text className="gx-orb__text" dy="4">{initials(title)}</text>
                )}

                {node.expandable && (
                  <g
                    className="gx-orb__badge"
                    transform={`translate(${r * 0.74},${-r * 0.74})`}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => onBadgeClick(event, node)}
                  >
                    <circle className={`gx-orb__badge-bg${busy ? ' gx-orb__badge-bg--busy' : ''}`} r={12} stroke={color} />
                    {!busy && (
                      <text className="gx-orb__badge-text" y={4} textAnchor="middle" fill={color}>
                        {expanded ? '−' : '+'}
                      </text>
                    )}
                  </g>
                )}

                {pinned.has(node.key) && !isRoot && <circle className="gx-orb__pin" cx={-r * 0.74} cy={-r * 0.74} r={4.5} />}

                {showLabel && (
                  <text className="gx-node__label" textAnchor="middle" y={r + 16}>
                    {truncate(title, 18)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Toolbar */}
      <div className="gx-orbbar">
        <div className="gx-orbbar__search">
          <Search size={15} aria-hidden="true" />
          <input
            type="text"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Find on this canvas…"
            aria-label="Find a node on this canvas"
            className="gx-orbbar__input"
            style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}
          />
        </div>

        {selectedKey && (
          <button type="button" onClick={onClearFocus} className={pillClass} style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}>
            <X size={14} aria-hidden="true" /> Clear focus
          </button>
        )}

        <button type="button" onClick={onExpandAll} disabled={expandAllBusy} className={pillClass} style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}>
          {expandAllBusy ? <Loader2 size={14} className="gx-spin" aria-hidden="true" /> : null}
          Expand all
        </button>
        <button type="button" onClick={onCollapseAll} className={pillClass} style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}>
          Collapse all
        </button>

        <div className="gx-orbbar__spacer" />

        <button type="button" onClick={reshuffle} aria-label="Shake the layout and release pinned nodes" title="Shake the layout and release pinned nodes" className={iconClass} style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}>
          <Shuffle size={15} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => fit()} aria-label="Fit everything on screen" title="Fit everything on screen" className={iconClass} style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}>
          <Scan size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setIsFullscreen((v) => !v)}
          aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
          title={isFullscreen ? 'Exit full screen' : 'Full screen'}
          className={iconClass}
          style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}
        >
          {isFullscreen ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
        </button>
        <button
          type="button"
          onClick={() => setTheme(dark ? 'light' : 'dark')}
          aria-label={dark ? 'Switch to the light canvas' : 'Switch to the dark canvas'}
          className={iconClass}
          style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}
        >
          {dark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
        </button>
      </div>

      {tooltip && (
        <div
          className="gx-orbtip"
          style={{
            left: Math.min(window.innerWidth - 300, Math.max(16, tooltip.x + 14)),
            top: Math.min(window.innerHeight - 220, Math.max(16, tooltip.y + 14)),
            background: s.panel,
            borderColor: s.panelBorder,
            color: s.text,
          }}
        >
          {tooltip.kind === 'node' ? (
            <>
              <strong>{tooltip.node.title}</strong>
              <span style={{ color: s.sub }}>Type: <span style={{ color: s.text }}>{tooltip.node.kind === 'group' ? (tooltip.node.groupOf ?? 'Group') : tooltip.node.label}</span></span>
              <span style={{ color: s.sub }}>ID: <span style={{ color: s.text, fontFamily: 'var(--mono)' }}>{tooltip.node.id}</span></span>
            </>
          ) : (
            <>
              <strong>{tooltip.edge.label}</strong>
              <span style={{ color: s.sub }}>Source: <span style={{ color: s.text }}>{tooltip.source?.title ?? tooltip.edge.from}</span></span>
              <span style={{ color: s.sub }}>Target: <span style={{ color: s.text }}>{tooltip.target?.title ?? tooltip.edge.to}</span></span>
            </>
          )}
        </div>
      )}

      {/* Categories drawer */}
      {categories.length > 0 && (
        <div className="gx-orbcats">
          {showCategories && (
            <div className="gx-orbcats__panel" style={{ background: s.panel, borderColor: s.panelBorder }}>
              <div className="gx-orbcats__head" style={{ color: s.sub }}>
                <span>Categories · tap to filter</span>
                <button type="button" onClick={() => setShowCategories(false)} aria-label="Close categories" style={{ color: s.sub }}>
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
              <ul className="gx-orbcats__list">
                {categories.map((c: CategoryColor) => {
                  const off = hiddenCategories.includes(c.key);
                  const count = nodes.filter((n) => categoryOf(n).key === c.key).length;
                  return (
                    <li key={c.key}>
                      <button type="button" aria-pressed={!off} onClick={() => toggleCategory(c.key)} className="gx-orbcats__item" style={{ opacity: off ? 0.35 : 1, color: s.text }}>
                        <span className="gx-orbcats__dot" style={{ background: c.hex, boxShadow: `0 0 8px ${c.hex}` }} aria-hidden="true" />
                        <span className="gx-orbcats__label">{c.label}</span>
                        <span className="gx-orbcats__count" style={{ color: s.sub }}>{count}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {hiddenCategories.length > 0 && (
                <button type="button" onClick={() => setHiddenCategories([])} className="gx-orbcats__reset">Reset category filters</button>
              )}
            </div>
          )}

          <button type="button" onClick={() => setShowCategories((v) => !v)} className="gx-orbcats__toggle" style={{ background: s.panel, borderColor: s.panelBorder, color: s.text }}>
            <span>Categories</span>
            <span className="gx-orbcats__badge" style={{ color: s.sub }}>{categories.length}</span>
          </button>
        </div>
      )}
    </div>
  );
}

function compact(value: number): string {
  if (value < 1000) return String(value);
  if (value < 1_000_000) return `${Math.round(value / 100) / 10}k`;
  return `${Math.round(value / 100_000) / 10}M`;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
