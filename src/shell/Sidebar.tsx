import React from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, PanelLeftClose } from 'lucide-react';
import type { View } from '../App';
import { resolveIcon, useNavigationData } from './navigationData';
import { Avatar } from '../ui';

export interface SidebarProps {
  currentView: View;
  hasSelectedOrg: boolean;
  userRole: string | null;
  userName?: string | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onNavigate: (view: View) => void;
  onLogout: () => void;
  /** Drawer mode: labels always shown, and navigating dismisses the panel. */
  asDrawer?: boolean;
  onRequestClose?: () => void;
}

/**
 * The primary navigation.
 *
 * Renders as a fixed column on desktop (260px, or a 76px icon rail when
 * collapsed) and as an overlay drawer below 1024px. Both share this component
 * so the role filter, the ordering and the active state cannot drift apart
 * between layouts.
 *
 * Collapsible sections (Intelligence Loop, Analytics, Knowledge, Automation)
 * render a single group header that toggles its children. Only one group is
 * open at a time. When the current view belongs to a collapsible section, that
 * section is auto-expanded so the active item is always visible.
 */
export function Sidebar({
  currentView, hasSelectedOrg, userRole, userName,
  collapsed, onToggleCollapsed, onNavigate, onLogout,
  asDrawer, onRequestClose,
}: SidebarProps) {
  // Already scoped to this session's role by the API — there is no second,
  // client-side role filter here.
  const { tree } = useNavigationData();
  // Labels are hidden only on the desktop icon rail. A drawer is an overlay
  // with room for text, so collapsing it would be a pure loss.
  const iconsOnly = collapsed && !asDrawer;

  const sectionIdForView = React.useCallback((view: View): string | null => {
    for (const section of tree) {
      if ((section.children ?? []).some((item) => item.route === view)) return section.id;
    }
    return null;
  }, [tree]);

  // Which collapsible section is currently open. Seeded from the active view so
  // a restored session lands with its section already open, and kept in step
  // with navigation by the layout effect below.
  const [expandedSection, setExpandedSection] = React.useState<string | null>(() => sectionIdForView(currentView));

  // Auto-expand the parent of the active view. Runs before paint (layout
  // effect) so the open/closed state matches the content with no flash.
  React.useLayoutEffect(() => {
    setExpandedSection(sectionIdForView(currentView));
  }, [currentView, sectionIdForView]);

  const toggleSection = (sectionId: string) => {
    setExpandedSection((prev) => (prev === sectionId ? null : sectionId));
  };

  const handleNavigate = (view: View, disabled: boolean) => {
    if (disabled) return;
    onNavigate(view);
    // A drawer that stays open over the screen it just navigated to hides the
    // result of the tap on precisely the devices with least room to spare.
    onRequestClose?.();
  };

  return (
    <nav
      className={`s-sidebar${iconsOnly ? ' s-sidebar-collapsed' : ''}${asDrawer ? ' s-sidebar-drawer' : ''}`}
      aria-label="Main navigation"
    >
      <div className="s-brand">
        <span className="s-brand-mark" aria-hidden="true">HP</span>
        {!iconsOnly && (
          <span className="s-brand-text">
            <span className="s-brand-name">Enterprise Brain</span>
            <span className="s-brand-sub">Organizational Intelligence</span>
          </span>
        )}

        {asDrawer ? (
          <button type="button" className="s-brand-btn" onClick={onRequestClose} aria-label="Close navigation">
            <PanelLeftClose size={18} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="s-brand-btn"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronLeft size={16} aria-hidden="true" />}
          </button>
        )}
      </div>

      {/* Only this region scrolls, so the brand and the profile stay put on a
          tall menu rather than scrolling away from the user. */}
      <div className="s-scroll">
        {tree.map((section) => {
          const items = section.children ?? [];
          if (items.length === 0) return null;

          // Collapsible sections become a single header that toggles its
          // children. Always-visible sections (Overview, Foundation, Account)
          // keep a static heading, and the icon rail keeps its rule.
          const isCollapsible = !iconsOnly && !!section.is_collapsible;
          const isExpanded = isCollapsible && expandedSection === section.id;

          return (
            <div className={`s-section${isCollapsible ? ` s-section-group${isExpanded ? ' s-section-expanded' : ''}` : ''}`} key={section.id}>
              {isCollapsible ? (
                <button
                  type="button"
                  className="s-section-group-header"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={isExpanded}
                >
                  <span>{section.label}</span>
                  <span className="s-section-chevron" aria-hidden="true">
                    <ChevronDown size={14} />
                  </span>
                </button>
              ) : iconsOnly || section.label === 'Account' ? (
                <span className="s-section-rule" aria-hidden="true" />
              ) : (
                <h2 className="s-section-title">{section.label}</h2>
              )}

              {(!isCollapsible || isExpanded) && (
                <ul className="s-list">
                  {items.map((item) => {
                    const view = item.route as View;
                    const Icon = resolveIcon(item.icon);
                    const disabled = (item.requires_org ?? true) && !hasSelectedOrg;
                    const active = currentView === view;

                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`s-item${active ? ' s-item-active' : ''}`}
                          onClick={() => handleNavigate(view, disabled)}
                          disabled={disabled}
                          // aria-current is the semantic half of "you are here";
                          // the gold rail is only the visual half, and a screen
                          // reader cannot see a rail.
                          aria-current={active ? 'page' : undefined}
                          title={
                            disabled ? 'Select an organization first'
                              : iconsOnly ? item.label
                                : undefined
                          }
                        >
                          <span className="s-item-icon"><Icon size={18} aria-hidden="true" /></span>
                          {!iconsOnly && <span className="s-item-label">{item.label}</span>}
                          {/* On the icon rail the label is still in the accessible
                              tree — a title attribute alone is not reliably
                              announced, and an icon-only button would otherwise be
                              nameless. */}
                          {iconsOnly && <span className="u-sr-only">{item.label}</span>}
                          {iconsOnly && <span className="s-tip" aria-hidden="true">{item.label}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <div className="s-profile">
        <div className="s-profile-row">
          <Avatar name={userName || 'Signed in user'} size="sm" tone="gold" />
          {!iconsOnly && (
            <span className="s-profile-text">
              <span className="s-profile-name">{userName || 'Signed in'}</span>
              {/* Only rendered when the role is actually known — inventing
                  "Member" for a null role would misreport the user's access. */}
              {userRole && <span className="s-profile-role">{userRole.replace(/_/g, ' ')}</span>}
            </span>
          )}
        </div>

        <button
          type="button"
          className="s-item s-logout"
          onClick={onLogout}
          title={iconsOnly ? 'Sign out' : undefined}
        >
          <span className="s-item-icon"><LogOut size={18} aria-hidden="true" /></span>
          {!iconsOnly && <span className="s-item-label">Sign out</span>}
          {iconsOnly && <span className="u-sr-only">Sign out</span>}
          {iconsOnly && <span className="s-tip" aria-hidden="true">Sign out</span>}
        </button>
      </div>
    </nav>
  );
}

/**
 * Drawer wrapper: focus trap, Escape, backdrop, scroll lock, focus restore.
 *
 * Every one of those is a thing a menu overlay silently gets wrong. Without the
 * trap, Tab walks behind the drawer into the page it is covering; without the
 * restore, closing it drops the keyboard user at the top of the document;
 * without the scroll lock, the page behind scrolls under the finger on iOS.
 */
export function SidebarDrawer({
  open, onClose, triggerRef, children,
}: {
  open: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const pointerDownOnBackdrop = React.useRef(false);

  React.useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusable = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => (typeof el.checkVisibility === 'function' ? el.checkVisibility() : true));

    focusable()[0]?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab') return;

      const items = focusable();
      if (items.length === 0) return;

      const first = items[0];
      const last = items[items.length - 1];

      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };

    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus?.();
    };
  }, [open, onClose, triggerRef]);

  if (!open) return null;

  return (
    <div
      className="s-drawer-backdrop"
      data-testid="sidebar-backdrop"
      // Dismiss only when the gesture BEGAN on the backdrop. A plain onClick
      // also fires when a drag started inside the panel and released outside
      // it, closing the menu mid-scroll.
      onMouseDown={(e) => { pointerDownOnBackdrop.current = e.target === e.currentTarget; }}
      onMouseUp={(e) => {
        if (pointerDownOnBackdrop.current && e.target === e.currentTarget) onClose();
        pointerDownOnBackdrop.current = false;
      }}
    >
      <div ref={panelRef} className="s-drawer-panel" role="dialog" aria-modal="true" aria-label="Navigation menu">
        {children}
      </div>
    </div>
  );
}
