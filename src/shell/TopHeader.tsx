import React from 'react';
import { Bell, ChevronRight, Menu, Search, Sparkles, UserRound } from 'lucide-react';
import type { View } from '../App';
import { NAV_VIEWS, VIEW_META, breadcrumbsFor } from './viewMeta';
import type { SectionId } from './viewMeta';
import { PLATFORM_SERVICES, visibleViewsForRole } from './roleAccess';
import { Avatar, IconButton } from '../ui';
import { AI_CAPABILITIES, capabilityRoute } from '../components/ai-intelligence/core';

export interface TopHeaderProps {
  view: View;
  orgName?: string;
  userName?: string | null;
  userRole: string | null;
  showMenuButton: boolean;
  // React 19 types RefObject<T> as possibly-null; the DOM ref prop still wants
  // the non-null form, so this is the shape both agree on.
  menuButtonRef: React.Ref<HTMLButtonElement>;
  onOpenDrawer: () => void;
  onNavigate: (view: View) => void;
  onLogout: () => void;
  onOpenCommandPalette: () => void;
  /** Opens the AI & Intelligence console at a sub-route ('' for its index). */
  onOpenAiConsole?: (route: string) => void;
  /** Rendered in the notifications slot when the app supplies one. */
  notificationSlot?: React.ReactNode;
}

/**
 * Sticky application header.
 *
 * NOTHING HERE IS INVENTED. Each control either drives an existing view or is
 * omitted. In particular there is no Help entry: the app has no help screen,
 * route or documentation target, and a button that looks live and does nothing
 * is worse than its absence — it costs a keyboard user a tab stop to discover
 * that it is a dead end.
 */
export function TopHeader({
  view, orgName, userName, userRole, showMenuButton, menuButtonRef,
  onOpenDrawer, onNavigate, onLogout, onOpenCommandPalette, onOpenAiConsole, notificationSlot,
}: TopHeaderProps) {
  const crumbs = breadcrumbsFor(view, orgName);
  const visible = visibleViewsForRole(userRole);
  const canOpenAssistant = visible.has('aiassistant');

  /* Every step of the path goes somewhere: a section opens its first screen this
     role may see, and the current screen's own name reopens it from the start. */
  const target = (crumb: { label: string; view?: View }, last: boolean): View | undefined =>
    crumb.view ?? (last
      ? view
      : NAV_VIEWS.find((v) => VIEW_META[v].section === (crumb.label as SectionId) && visible.has(v)));

  return (
    <header className="s-header">
      <div className="s-header-left">
        {showMenuButton && (
          <button
            ref={menuButtonRef}
            type="button"
            className="s-menu-btn"
            onClick={onOpenDrawer}
            aria-label="Open navigation menu"
            aria-haspopup="dialog"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        )}

        <nav aria-label="Breadcrumb" className="s-crumbs">
          <ol>
            {crumbs.map((c, i) => {
              const last = i === crumbs.length - 1;
              const to = target(c, last);
              return (
                <li key={`${c.label}-${i}`}>
                  {i > 0 && <ChevronRight className="s-crumb-sep" aria-hidden="true" />}
                  {to ? (
                    <button
                      type="button"
                      className={last ? 'u-crumb-reset s-crumb-current' : 's-crumb-link'}
                      aria-current={last ? 'page' : undefined}
                      onClick={() => onNavigate(to)}
                    >
                      {c.label}
                    </button>
                  ) : (
                    <span className="s-crumb-static">{c.label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      <div className="s-header-right">
        {/* The open screen puts its own view buttons here. */}
        <div id="s-header-module" />
        <button type="button" className="s-search-btn" onClick={onOpenCommandPalette}>
          <Search size={16} aria-hidden="true" />
          <span className="s-search-label">Jump to…</span>
          <kbd className="s-kbd">Ctrl K</kbd>
        </button>

        {/*
          Navigates to the existing AI Assistant screen. It is labelled as
          navigation rather than dressed up as a search field, because typing
          here would imply results this header cannot produce.
        */}
        {canOpenAssistant && (
          <IconButton label="Go to AI Assistant" onClick={() => onNavigate('aiassistant')}>
            <Search size={18} aria-hidden="true" />
          </IconButton>
        )}

        {/* Supplied by the app when a real notification source exists. No
            placeholder bell and no invented unread count when it does not. */}
        {notificationSlot ?? (
          <IconButton label="Notifications are not available" disabled>
            <Bell size={18} aria-hidden="true" />
          </IconButton>
        )}

        <UserMenu
          userName={userName}
          userRole={userRole}
          onLogout={onLogout}
          onOpenSettings={() => onNavigate('settings')}
          canOpenSettings={visible.has('settings')}
          platformServices={PLATFORM_SERVICES.filter((v) => visible.has(v))}
          onNavigate={onNavigate}
          onOpenAiConsole={visible.has('ai') ? onOpenAiConsole : undefined}
        />
      </div>
    </header>
  );
}

function UserMenu({
  userName, userRole, onLogout, onOpenSettings, canOpenSettings, platformServices, onNavigate, onOpenAiConsole
}: {
  userName?: string | null;
  userRole: string | null;
  onLogout: () => void;
  onOpenSettings: () => void;
  canOpenSettings: boolean;

  /** Platform Services views this role may reach. Empty hides the group. */
  platformServices: View[];
  onNavigate: (view: View) => void;

  onOpenAiConsole?: (route: string) => void;

}) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    // pointerdown, not click: a click listener fires after the menu has already
    // re-rendered, which makes the outside-click test race with the item that
    // was clicked.
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  const close = () => { setOpen(false); triggerRef.current?.focus(); };

  return (
    <div className="s-usermenu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="s-usermenu-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={userName ? `Account menu for ${userName}` : 'Account menu'}
      >
        {userName ? <Avatar name={userName} size="sm" /> : <UserRound size={18} aria-hidden="true" />}
      </button>

      {open && (
        <div className={`s-usermenu-panel${onOpenAiConsole ? ' s-usermenu-panel--wide' : ''}`} role="menu">
          {/* Identity is shown only when the app actually knows it. No sample
              names, and no role invented for a user whose role is unknown. */}
          <div className="s-usermenu-head">
            <span className="s-usermenu-name">{userName || 'Signed in'}</span>
            {userRole && <span className="s-usermenu-role">{userRole.replace(/_/g, ' ')}</span>}
          </div>

          {platformServices.length > 0 && (
            <div className="s-usermenu-group" role="group" aria-labelledby="s-usermenu-platform">
              <span id="s-usermenu-platform" className="s-usermenu-group-label">Platform Services</span>
              <div className="s-usermenu-grid">
                {platformServices.map((v) => {
                  const { label, icon: Icon } = VIEW_META[v];
                  return (
                    <button key={v} type="button" role="menuitem" className="s-usermenu-item s-usermenu-tile" onClick={() => { close(); onNavigate(v); }}>
                      <Icon size={15} aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="s-usermenu-scroll">
            {canOpenSettings && (
              <button type="button" role="menuitem" className="s-usermenu-item" onClick={() => { close(); onOpenSettings(); }}>
                Settings
              </button>
            )}

            {onOpenAiConsole && (
              <div className="s-usermenu-section">
                <button
                  type="button"
                  role="menuitem"
                  className="s-usermenu-item s-usermenu-item--ai"
                  onClick={() => { setOpen(false); onOpenAiConsole(''); }}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  AI &amp; Intelligence
                </button>

                {/* The capabilities themselves, so an administrator reaches the one
                    they want in one click rather than two. The console above is
                    still there for the overview. */}
                {AI_CAPABILITIES.map((capability) => (
                  <button
                    key={capability.id}
                    type="button"
                    role="menuitem"
                    className="s-usermenu-item s-usermenu-subitem"
                    onClick={() => { setOpen(false); onOpenAiConsole(capabilityRoute(capability)); }}
                  >
                    <span>{capability.displayName ?? capability.name}</span>
                    {capability.status !== 'live' && (
                      <span className="s-usermenu-tag">{capability.status === 'in-progress' ? 'WIP' : 'Soon'}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className={onOpenAiConsole ? 's-usermenu-footer' : undefined}>
            <button type="button" role="menuitem" className="s-usermenu-item s-usermenu-danger" onClick={() => { setOpen(false); onLogout(); }}>
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
