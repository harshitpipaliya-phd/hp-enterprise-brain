import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Check, Lock, LogIn, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, Unplug } from 'lucide-react';
import { atlassianApi, type AtlassianConnection, type AtlassianServiceName, type AtlassianState } from '../../../api/atlassianNotion';
import { useToast } from '../../Toast';
import { AtlassianAppRow, AtlassianKeyForm, useCountUpValue } from './AtlassianCredentials';
import { errorInfo, formatDate, type ErrorInfo } from './helpers';
import { ConfirmDialog, ErrorBanner, Notice, Pill } from './parts';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './Slack.css';
import './AtlassianNotion.css';

const POLL_MS = 3000;

export type AtlassianCallback = { status: 'connected' | 'denied' | 'error'; reason?: string } | null;

export interface AtlassianScopeProps {
  conn: AtlassianConnection;
  busy: string | null;
  act: (key: string, fn: () => Promise<void>) => Promise<void>;
  onSaved: (c: AtlassianConnection) => void;
  onCancel: () => void;
}

export interface AtlassianConfig {
  title: string;
  eyebrow: string;
  blurb: string;
  Icon: LucideIcon;
  signInBlurb: string;
  permissions: string;
  itemsLabel: string;
  scopeButtonLabel: string;
  scopeStepHint: string;
  disconnectNote: string;
  aside: Array<{ title: string; Icon: LucideIcon; items: string[] }>;
}

const REASONS: Record<string, string> = {
  credentials_rejected: 'Atlassian rejected the Client ID or secret. Replace them below and sign in again.',
  bad_state: 'The sign-in link expired. Start again with Connect.',
  authorization_failed: 'Atlassian did not complete the sign-in. Please try again.',
};

function AtlassianArt({ running, Icon }: { running: boolean; Icon: LucideIcon }) {
  return (
    <div className="gd-art" data-running={running} aria-hidden>
      <span className="gd-orb o1" />
      <span className="gd-orb o2" />
      <span className="gd-orb o3" />
      <div className="gd-stack">
        <span className="gd-doc d1" />
        <span className="gd-doc d2" />
        <span className="gd-doc d3" />
        <span className="gd-folder">
          <Icon size={34} />
        </span>
      </div>
      <span className="gd-beam" />
      <span className="gd-shield">
        <ShieldCheck size={22} />
      </span>
      <span className="gd-beam b2" />
      <span className="gd-brain">
        <Sparkles size={24} />
      </span>
    </div>
  );
}

/** Shared connector screen for Confluence Cloud and Jira Cloud. */
export default function AtlassianConnector({
  service,
  callback = null,
  config,
  scopeSummary,
  renderScope,
}: {
  service: AtlassianServiceName;
  callback?: AtlassianCallback;
  config: AtlassianConfig;
  scopeSummary: (c: AtlassianConnection | null) => string | null;
  renderScope: (p: AtlassianScopeProps) => ReactNode;
}) {
  const { showToast } = useToast();
  const [state, setState] = useState<AtlassianState | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [cbNotice, setCbNotice] = useState<AtlassianCallback>(
    callback && callback.status !== 'connected' ? callback : null
  );
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editingKeys, setEditingKeys] = useState(false);
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try {
      const s = await atlassianApi.state();
      setState(s);
      setError(null);
      if (s.ready) setMigration(false);
    } catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else setError(info);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (callback?.status === 'connected') {
      showToast('success', `${config.title} connected. Next, choose what to import.`);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const conn = state?.services?.[service] ?? null;
  const running = conn?.status === 'syncing' || conn?.last_sync_status === 'running';
  const setConn = useCallback(
    (c: AtlassianConnection) =>
      setState((s) => (s ? { ...s, services: { ...s.services, [service]: c } } : s)),
    [service]
  );

  useEffect(() => {
    if (running) {
      wasRunning.current = true;
      const t = setInterval(() => void load(), POLL_MS);
      return () => clearInterval(t);
    }
    if (wasRunning.current && conn) {
      wasRunning.current = false;
      const ok = conn.last_sync_status === 'success' && conn.status !== 'error';
      showToast(
        ok ? 'success' : 'error',
        ok
          ? `${config.title} synced (${(conn.record_count ?? 0).toLocaleString()} ${config.itemsLabel.toLowerCase()}).`
          : conn.last_sync_message ?? conn.status_message ?? `${config.title} sync did not finish.`
      );
    }
  }, [running, conn, load, showToast, config.title, config.itemsLabel]);

  const act = useCallback(
    async (key: string, fn: () => Promise<void>) => {
      setBusy(key);
      setError(null);
      try {
        await fn();
      } catch (e) {
        const info = errorInfo(e);
        if (info.code === 'migration_pending') setMigration(true);
        else {
          setError(info);
          if (info.code === 'not_configured') await load();
        }
      } finally {
        setBusy(null);
      }
    },
    [load]
  );

  const items = useCountUpValue(conn?.record_count ?? 0);
  const signIn = () =>
    act('connect', async () => {
      window.location.assign((await atlassianApi.connect(service)).url);
    });
  const sync = () =>
    act('sync', async () => {
      setConn((await atlassianApi.sync(service)).connection);
      showToast('info', 'Sync started.');
    });
  const saveKeys = (id: string, secret: string) =>
    act('keys', async () => {
      setState(await atlassianApi.saveCredentials(id, secret));
      setEditingKeys(false);
      showToast('success', 'Atlassian app saved. You can sign in now.');
    });
  const removeKeys = () =>
    act('keys', async () => {
      setState(await atlassianApi.clearCredentials());
      showToast('success', 'Atlassian app credentials removed.');
    });
  const disconnect = () =>
    act('disconnect', async () => {
      await atlassianApi.disconnect(service);
      setConfirm(false);
      setPicking(false);
      showToast('success', `${config.title} disconnected.`);
      await load();
    });

  const header = (
    <section className="gd-hero">
      <div className="gd-hero-copy">
        <span className="gd-eyebrow">
          <Lock size={12} aria-hidden /> {config.eyebrow}
        </span>
        <h2>{config.title}</h2>
        <p>{config.blurb}</p>
        {conn && <Pill value={conn.status} />}
      </div>
      <AtlassianArt running={running} Icon={config.Icon} />
    </section>
  );

  if (!state && !migration) {
    return (
      <div className="dbc gd sl">
        {header}
        <ErrorBanner error={error} />
        {error ? (
          <div>
            <button type="button" className="dbc-btn" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="dbc-skeleton" style={{ minHeight: 160 }} />
        )}
      </div>
    );
  }

  const ready = !!state && state.ready && !migration;
  const configured = !!state?.configured;
  const signedIn = !!conn && conn.status !== 'reauthorize';
  const summary = scopeSummary(conn);
  const chosen = !!summary;
  const stage = !signedIn ? 0 : !chosen ? 1 : 2;
  const steps: Array<[string, string, string, boolean]> = [
    ['1', `Connect ${config.title}`, conn ? conn.account_name ?? conn.account_email ?? 'Connected' : 'Allow read-only access', signedIn],
    ['2', 'Choose scope', summary ?? config.scopeStepHint, chosen],
    ['3', 'Sync', conn?.last_sync_at ? `${(conn.record_count ?? 0).toLocaleString()} ${config.itemsLabel.toLowerCase()}` : 'Import items', conn?.last_sync_status === 'success'],
  ];
  const canSync = chosen && !running && !!conn && conn.status !== 'reauthorize' && !busy;

  return (
    <div className="dbc gd sl">
      {header}
      <ErrorBanner error={error} />
      {cbNotice?.status === 'denied' && (
        <Notice tone="warn">
          Atlassian sign-in was cancelled or access was not granted, so nothing was connected. You can try again
          whenever you are ready.{' '}
          <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>
            Dismiss
          </button>
        </Notice>
      )}
      {cbNotice?.status === 'error' && (
        <Notice tone="crit">
          Atlassian sign-in could not be completed.{' '}
          {(cbNotice.reason && REASONS[cbNotice.reason]) ||
            'Please try again, and ask your administrator to check the Atlassian app settings if it keeps failing.'}{' '}
          <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>
            Dismiss
          </button>
        </Notice>
      )}

      {ready && (
        <>
          <div className="gd-rail" aria-hidden>
            <i style={{ width: `${(stage / 2) * 100}%` }} />
          </div>
          <ol className="gd-flow" aria-label="Steps">
            {steps.map(([n, t, sub, done], i) => (
              <li key={n} data-done={String(done)} data-active={String(stage === i)}>
                <span className="gd-num">{done ? <Check size={15} aria-hidden /> : n}</span>
                <span>
                  <strong>{t}</strong>
                  <small>{sub}</small>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}

      <div className="gd-layout">
        <div className="gd-main">
          {!ready && (
            <div className="gd-card">
              <h3>One-time update needed</h3>
              <p>
                {config.title} needs a small database update before it can be used. Ask your administrator to run{' '}
                <code>php artisan migrate</code>, then reload this page.
              </p>
            </div>
          )}

          {ready && state && (!configured || editingKeys) && (
            <AtlassianKeyForm
              state={state}
              replacing={configured}
              busy={busy === 'keys'}
              permissions={config.permissions}
              onSave={(a, b) => void saveKeys(a, b)}
              onCancel={editingKeys ? () => setEditingKeys(false) : undefined}
            />
          )}

          {ready && configured && !editingKeys && !conn && (
            <div className="gd-card gd-center">
              <h3>Connect {config.title}</h3>
              <p>{config.signInBlurb}</p>
              <button
                type="button"
                className="dbc-btn dbc-btn-glow"
                data-variant="primary"
                onClick={() => void signIn()}
                disabled={busy === 'connect'}
              >
                <LogIn size={15} aria-hidden />
                {busy === 'connect' ? 'Opening Atlassian…' : `Connect ${config.title}`}
              </button>
            </div>
          )}

          {ready && configured && !editingKeys && conn && (
            <>
              {conn.status === 'reauthorize' && (
                <Notice tone="warn">
                  Atlassian access expired or was revoked{conn.status_message ? ` (${conn.status_message})` : ''}.{' '}
                  <button type="button" className="dbc-btn" onClick={() => void signIn()} disabled={busy === 'connect'}>
                    Reconnect
                  </button>
                </Notice>
              )}
              {conn.status === 'error' && (
                <Notice tone="crit">
                  {conn.status_message || `${config.title} reported a problem. Try syncing again, or update the scope.`}
                </Notice>
              )}
              <div className="gd-card gd-live" data-running={running}>
                <div className="gd-stats">
                  <div className="gd-stat">
                    <small>Account / Site</small>
                    <strong className="sl-sub">{conn.account_name || conn.account_email || '—'}</strong>
                  </div>
                  <div className="gd-stat">
                    <small>Scope</small>
                    <strong>{summary ?? 'Not chosen yet'}</strong>
                  </div>
                  <div className="gd-stat gd-big">
                    <small>{config.itemsLabel}</small>
                    <strong>{conn.record_count === null ? '—' : items.toLocaleString()}</strong>
                  </div>
                  <div className="gd-stat">
                    <small>Last sync</small>
                    <strong>
                      {formatDate(conn.last_sync_at)}
                      {conn.last_sync_status && conn.last_sync_status !== 'success' ? ` (${conn.last_sync_status})` : ''}
                    </strong>
                  </div>
                </div>
                {running && <div className="gd-progress" role="status" aria-label="Sync in progress"><i /></div>}
                {conn.last_sync_status === 'failed' && conn.last_sync_message && <Notice tone="crit">{conn.last_sync_message}</Notice>}
                {conn.last_sync_status === 'success' && conn.last_sync_message && <small className="an-note">{conn.last_sync_message}</small>}
                <div className="dbc-actions">
                  <button
                    type="button"
                    className="dbc-btn"
                    onClick={() => setPicking(true)}
                    disabled={conn.status === 'reauthorize' || running}
                  >
                    <SlidersHorizontal size={14} aria-hidden />
                    {chosen ? 'Change scope' : config.scopeButtonLabel}
                  </button>
                  <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void sync()} disabled={!canSync}>
                    <RefreshCw size={14} aria-hidden className={running ? 'gd-spin' : undefined} />
                    {running ? 'Syncing…' : 'Sync now'}
                  </button>
                  <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirm(true)} disabled={!!busy}>
                    <Unplug size={14} aria-hidden />
                    Disconnect
                  </button>
                </div>
                {!chosen && conn.status !== 'reauthorize' && (
                  <small className="an-note">Choose a scope first. Sync stays off until you do.</small>
                )}
              </div>
              {picking && conn.status !== 'reauthorize' &&
                renderScope({
                  conn,
                  busy,
                  act,
                  onCancel: () => setPicking(false),
                  onSaved: (c) => {
                    setConn(c);
                    setPicking(false);
                    showToast('success', 'Scope saved. You can sync now.');
                  },
                })}
            </>
          )}
        </div>
        {ready && state && (
          <aside className="gd-aside" aria-label="About this connector">
            {config.aside.map((card) => (
              <div key={card.title} className="gd-side-card">
                <h4>
                  <card.Icon size={15} aria-hidden /> {card.title}
                </h4>
                <ul>
                  {card.items.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              </div>
            ))}
            <AtlassianAppRow
              state={state}
              busy={busy === 'keys'}
              onReplace={() => setEditingKeys(true)}
              onRemove={() => void removeKeys()}
            />
          </aside>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Disconnect ${config.title}?`}
          confirmLabel="Disconnect"
          busy={busy === 'disconnect'}
          body={<p>The stored Atlassian token and sync cursor are deleted, and nothing more is read. {config.disconnectNote}</p>}
          onCancel={() => setConfirm(false)}
          onConfirm={() => void disconnect()}
        />
      )}
    </div>
  );
}
