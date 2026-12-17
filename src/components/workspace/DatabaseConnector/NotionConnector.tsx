import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Eye, EyeOff, KeyRound, Lock, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, Unplug } from 'lucide-react';
import { notionApi, type NotionConnection, type NotionSearchItem, type NotionState } from '../../../api/atlassianNotion';
import { useToast } from '../../Toast';
import { useCountUpValue } from './AtlassianCredentials';
import { errorInfo, formatDate, type ErrorInfo } from './helpers';
import { ConfirmDialog, ErrorBanner, Notice, Pill } from './parts';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './Slack.css';
import './AtlassianNotion.css';

export const MAX_NOTION_ITEMS = 20;
const POLL_MS = 3000;

function NotionArt({ running }: { running: boolean }) {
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
          <BookOpen size={34} />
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

/** Write-only internal integration token form for Notion. */
function NotionTokenForm({
  canSave,
  replacing,
  busy,
  onSave,
  onCancel,
}: {
  canSave: boolean;
  replacing: boolean;
  busy: boolean;
  onSave: (token: string) => void;
  onCancel?: () => void;
}) {
  const [token, setToken] = useState('');
  const [show, setShow] = useState(false);
  const ready = token.trim().length >= 10 && canSave;

  return (
    <div className="gd-card gd-setup">
      <h3>{replacing ? 'Replace Notion integration token' : 'Connect your Notion integration'}</h3>
      <p>
        Create an internal integration in Notion once, share the pages or databases you want to import with it, and
        paste its secret token below. The token is stored encrypted and never shown again.
      </p>
      <ol className="gd-steps">
        <li>
          Open <strong>notion.so/my-integrations</strong> and create a <strong>New integration</strong> (Internal) with
          read content capabilities.
        </li>
        <li>
          Copy the <strong>Internal Integration Secret</strong> and paste it below.
        </li>
        <li>
          In Notion, open each page or database you want to read and choose <strong>Connections → Connect to</strong> your
          integration.
        </li>
      </ol>
      {!canSave && (
        <Notice tone="warn">
          Saving tokens needs a one-time database update. Ask an administrator to run the pending migrations (<code>php artisan migrate</code>).
        </Notice>
      )}
      <form
        className="gd-keys"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSave(token.trim());
        }}
      >
        <div className="dbc-field">
          <span>Integration token</span>
          <div className="gd-secret">
            <input
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              spellCheck={false}
              aria-label="Integration token"
              placeholder="ntn_... or secret_..."
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
            <button
              type="button"
              className="gd-eye"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? 'Hide token' : 'Show token'}
              aria-pressed={show}
            >
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>
        <div className="dbc-actions">
          <button type="submit" className="dbc-btn dbc-btn-glow" data-variant="primary" disabled={!ready || busy}>
            <KeyRound size={14} />
            {busy ? 'Testing & saving…' : 'Save and connect'}
          </button>
          {onCancel && (
            <button type="button" className="dbc-btn" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
        <small className="gd-lock">
          <Lock size={12} aria-hidden /> Encrypted with your server key. Only you can replace or remove it.
        </small>
      </form>
    </div>
  );
}

/** Tick up to 20 shared Notion pages or databases. */
function NotionScopePicker({
  conn,
  busy,
  act,
  onSaved,
  onCancel,
}: {
  conn: NotionConnection;
  busy: string | null;
  act: (key: string, fn: () => Promise<void>) => Promise<void>;
  onSaved: (c: NotionConnection) => void;
  onCancel: () => void;
}) {
  const [items, setItems] = useState<NotionSearchItem[] | null>(null);
  const [picked, setPicked] = useState<Array<{ id: string; type: 'page' | 'database' }>>(() =>
    (conn.scope?.items ?? []).slice(0, MAX_NOTION_ITEMS).map((i) => ({ id: i.id, type: i.type }))
  );
  const [query, setQuery] = useState('');

  useEffect(() => {
    void act('pages', async () => {
      setItems((await notionApi.pages()).pages ?? []);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const full = picked.length >= MAX_NOTION_ITEMS;
  const isPicked = (id: string) => picked.some((p) => p.id === id);
  const toggle = (item: NotionSearchItem) =>
    setPicked((prev) =>
      prev.some((p) => p.id === item.id)
        ? prev.filter((p) => p.id !== item.id)
        : prev.length >= MAX_NOTION_ITEMS
          ? prev
          : [...prev, { id: item.id, type: item.object }]
    );

  const shown = (items ?? []).filter((i) => i.title.toLowerCase().includes(query.trim().toLowerCase()));
  const save = () =>
    void act('scope', async () => {
      onSaved((await notionApi.setScope(picked)).connection);
    });

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose Notion pages and databases">
      <div className="sl-picker-head">
        <h3>Shared pages &amp; databases</h3>
        <span className="sl-count" aria-live="polite" data-full={String(full)}>
          {picked.length} of {MAX_NOTION_ITEMS} selected
        </span>
      </div>
      <input
        className="sl-search dbc-input"
        type="search"
        aria-label="Search pages and databases"
        placeholder="Search shared pages or databases"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {items === null && (
        <div className="gd-tiles" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="dbc-skeleton gd-tile-skel" />
          ))}
        </div>
      )}
      {items?.length === 0 && (
        <p className="dbc-muted">No pages or databases are shared with this integration yet.</p>
      )}
      {items && items.length > 0 && shown.length === 0 && (
        <p className="dbc-muted">No item matches “{query}”.</p>
      )}
      {shown.length > 0 && (
        <ul className="sl-checks" aria-label="Notion items">
          {shown.map((item) => {
            const on = isPicked(item.id);
            return (
              <li key={item.id} data-on={String(on)}>
                <label>
                  <input
                    type="checkbox"
                    aria-label={item.title}
                    checked={on}
                    disabled={!on && full}
                    onChange={() => toggle(item)}
                  />
                  <span className="sl-check-name">{item.title}</span>
                  <small className="an-kind">{item.object}</small>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {full && (
        <small className="sl-note">
          You have reached the limit of {MAX_NOTION_ITEMS} items. Untick one to choose another.
        </small>
      )}
      <div className="sl-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Read-only. Only pages and databases explicitly shared with your integration are visible.</li>
          <li>Title, properties summary, and text blocks (up to 4,000 characters) are indexed.</li>
          <li>Syncs incrementally by last edited timestamp.</li>
        </ul>
      </div>
      <div className="dbc-actions">
        <button
          type="button"
          className="dbc-btn dbc-btn-glow"
          data-variant="primary"
          onClick={save}
          disabled={picked.length === 0 || busy === 'scope'}
        >
          {busy === 'scope' ? 'Saving…' : 'Use this scope'}
        </button>
        <button type="button" className="dbc-btn" onClick={onCancel}>
          Cancel
        </button>
        {picked.length === 0 && items && items.length > 0 && (
          <small className="sl-note">Tick at least one page or database.</small>
        )}
      </div>
    </div>
  );
}

const scopeSummary = (c: NotionConnection | null): string | null => {
  const n = c?.scope?.items?.length ?? 0;
  return n > 0 ? `${n} page${n === 1 ? '' : 's'} / database${n === 1 ? '' : 's'}` : null;
};

export default function NotionConnector() {
  const { showToast } = useToast();
  const [state, setState] = useState<NotionState | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editingToken, setEditingToken] = useState(false);
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try {
      const s = await notionApi.state();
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

  const conn = state?.connection ?? null;
  const running = conn?.status === 'syncing' || conn?.last_sync_status === 'running';
  const setConn = useCallback(
    (c: NotionConnection) => setState((s) => (s ? { ...s, connection: c } : s)),
    []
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
          ? `Notion synced (${(conn.record_count ?? 0).toLocaleString()} pages).`
          : conn.last_sync_message ?? conn.status_message ?? 'Notion sync did not finish.'
      );
    }
  }, [running, conn, load, showToast]);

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
          if (info.code === 'not_connected') await load();
        }
      } finally {
        setBusy(null);
      }
    },
    [load]
  );

  const itemsCount = useCountUpValue(conn?.record_count ?? 0);
  const saveToken = (token: string) =>
    act('token', async () => {
      setState(await notionApi.saveCredentials(token));
      setEditingToken(false);
      showToast('success', 'Notion connected. Next, choose the pages or databases to read.');
    });
  const clearToken = () =>
    act('token', async () => {
      setState(await notionApi.clearCredentials());
      showToast('success', 'Notion integration token removed.');
    });
  const sync = () =>
    act('sync', async () => {
      setConn((await notionApi.sync()).connection);
      showToast('info', 'Sync started.');
    });
  const disconnect = () =>
    act('disconnect', async () => {
      await notionApi.disconnect();
      setConfirm(false);
      setPicking(false);
      showToast('success', 'Notion disconnected.');
      await load();
    });

  const header = (
    <section className="gd-hero">
      <div className="gd-hero-copy">
        <span className="gd-eyebrow">
          <Lock size={12} aria-hidden /> Read-only · Shared pages &amp; databases
        </span>
        <h2>Notion</h2>
        <p>
          Bring internal knowledge bases, runbooks, and project documentation from the Notion pages and databases you
          share into searchable intelligence.
        </p>
        {conn && <Pill value={conn.status} />}
      </div>
      <NotionArt running={running} />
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
  const activeConn = !!conn && conn.status !== 'reauthorize' && configured;
  const summary = scopeSummary(conn);
  const chosen = !!summary;
  const stage = !activeConn ? 0 : !chosen ? 1 : 2;
  const steps: Array<[string, string, string, boolean]> = [
    ['1', 'Connect integration', conn ? conn.workspace_name ?? conn.account_name ?? 'Connected' : 'Enter integration token', activeConn],
    ['2', 'Choose pages', summary ?? 'Pick up to 20 pages/databases', chosen],
    ['3', 'Sync', conn?.last_sync_at ? `${(conn.record_count ?? 0).toLocaleString()} pages` : 'Import page excerpts', conn?.last_sync_status === 'success'],
  ];
  const canSync = chosen && !running && activeConn && !busy;

  return (
    <div className="dbc gd sl">
      {header}
      <ErrorBanner error={error} />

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
                Notion needs a small database update before it can be used. Ask your administrator to run{' '}
                <code>php artisan migrate</code>, then reload this page.
              </p>
            </div>
          )}

          {ready && state && (!configured || editingToken) && (
            <NotionTokenForm
              canSave={state.credentials.can_save}
              replacing={configured}
              busy={busy === 'token'}
              onSave={(t) => void saveToken(t)}
              onCancel={editingToken ? () => setEditingToken(false) : undefined}
            />
          )}

          {ready && configured && !editingToken && conn && (
            <>
              {conn.status === 'reauthorize' && (
                <Notice tone="warn">
                  Notion access needs a fresh token{conn.status_message ? ` (${conn.status_message})` : ''}.{' '}
                  <button type="button" className="dbc-btn" onClick={() => setEditingToken(true)}>
                    Enter token
                  </button>
                </Notice>
              )}
              {conn.status === 'error' && (
                <Notice tone="crit">
                  {conn.status_message || 'Notion reported a problem. Try syncing again, or update the selected pages.'}
                </Notice>
              )}
              <div className="gd-card gd-live" data-running={running}>
                <div className="gd-stats">
                  <div className="gd-stat">
                    <small>Workspace</small>
                    <strong className="sl-sub">{conn.workspace_name || conn.account_name || '—'}</strong>
                  </div>
                  <div className="gd-stat">
                    <small>Scope</small>
                    <strong>{summary ?? 'Not chosen yet'}</strong>
                  </div>
                  <div className="gd-stat gd-big">
                    <small>Pages indexed</small>
                    <strong>{conn.record_count === null ? '—' : itemsCount.toLocaleString()}</strong>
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
                    disabled={!activeConn || running}
                  >
                    <SlidersHorizontal size={14} aria-hidden />
                    {chosen ? 'Change scope' : 'Choose pages'}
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
                {!chosen && activeConn && (
                  <small className="an-note">Choose pages or databases first. Sync stays off until you do.</small>
                )}
              </div>
              {picking && activeConn && (
                <NotionScopePicker
                  conn={conn}
                  busy={busy}
                  act={act}
                  onCancel={() => setPicking(false)}
                  onSaved={(c) => {
                    setConn(c);
                    setPicking(false);
                    showToast('success', 'Scope saved. You can sync now.');
                  }}
                />
              )}
            </>
          )}
        </div>
        {ready && state && (
          <aside className="gd-aside" aria-label="About this connector">
            <div className="gd-side-card">
              <h4>
                <BookOpen size={15} aria-hidden /> What gets imported
              </h4>
              <ul>
                <li>Up to {MAX_NOTION_ITEMS} pages or databases shared with your integration</li>
                <li>Page title, properties summary, and text blocks (capped at 4,000 characters)</li>
                <li>Incremental sync by last edited time</li>
              </ul>
            </div>
            <div className="gd-side-card">
              <h4>
                <ShieldCheck size={15} aria-hidden /> Safety
              </h4>
              <ul>
                <li>Read-only. Nothing in Notion is ever modified</li>
                <li>Token is sealed at rest and never returned by the API</li>
                <li>Sync runs only when you press Sync now</li>
              </ul>
            </div>
            {state.credentials.source === 'app' && (
              <div className="gd-side-card">
                <h4>
                  <KeyRound size={15} aria-hidden /> Integration token
                </h4>
                <div className="gd-appkeys">
                  <span>Token stored encrypted</span>
                  <button type="button" className="dbc-btn" onClick={() => setEditingToken(true)}>
                    Replace
                  </button>
                  <button type="button" className="dbc-btn" data-variant="danger" onClick={() => void clearToken()} disabled={busy === 'token'}>
                    Remove
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title="Disconnect Notion?"
          confirmLabel="Disconnect"
          busy={busy === 'disconnect'}
          body={<p>The stored integration token and sync cursor are deleted, and nothing more is read. Pages already imported stay in the Brain.</p>}
          onCancel={() => setConfirm(false)}
          onConfirm={() => void disconnect()}
        />
      )}
    </div>
  );
}
