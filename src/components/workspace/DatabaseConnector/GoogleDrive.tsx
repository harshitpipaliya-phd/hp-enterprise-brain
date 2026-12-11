import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Copy, Eye, EyeOff, Folder, FolderOpen, KeyRound, Lock, LogIn, RefreshCw, Search, ShieldCheck, Sparkles, Unplug } from 'lucide-react';
import { googleDriveApi } from '../../../api/googleDrive';
import type { DriveFolder, DriveState } from '../../../api/googleDrive';
import { useToast } from '../../Toast';
import { ConfirmDialog, ErrorBanner, Notice, Pill } from './parts';
import { errorInfo, formatDate, type ErrorInfo } from './helpers';
import { tilt } from './tilt';
import './DatabaseConnector.css';
import './GoogleDrive.css';

const POLL_MS = 3000;

/** Animates a number up to its target (skipped entirely under prefers-reduced-motion). */
function useCountUp(target: number): number {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || from.current === target) { setV(target); from.current = target; return; }
    const start = performance.now(); const a = from.current; let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 900);
      setV(Math.round(a + (target - a) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

/** Decorative: files flow from Drive through a read-only shield into the Brain. */
function DriveArt({ running }: { running: boolean }) {
  return (
    <div className="gd-art" data-running={running} aria-hidden>
      <span className="gd-orb o1" /><span className="gd-orb o2" /><span className="gd-orb o3" />
      <div className="gd-stack">
        <span className="gd-doc d1" /><span className="gd-doc d2" /><span className="gd-doc d3" />
        <span className="gd-folder"><FolderOpen size={34} /></span>
      </div>
      <span className="gd-beam" />
      <span className="gd-shield"><ShieldCheck size={22} /></span>
      <span className="gd-beam b2" />
      <span className="gd-brain"><Sparkles size={24} /></span>
    </div>
  );
}

/** Google Drive: sign in, pick one folder, sync. Three short steps, nothing else on screen. */
export default function GoogleDrive() {
  const { showToast } = useToast();
  const [state, setState] = useState<DriveState | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [trail, setTrail] = useState<DriveFolder[]>([]);
  const [folders, setFolders] = useState<DriveFolder[] | null>(null);
  const [filter, setFilter] = useState('');
  const wasRunning = useRef(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [editingKeys, setEditingKeys] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try { setState(await googleDriveApi.state()); setError(null); } catch (e) { setError(errorInfo(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const conn = state?.connection ?? null;
  const running = conn?.last_sync_status === 'running';
  const files = useCountUp(conn?.record_count ?? 0);

  // While a sync runs, poll; announce the result once when it stops.
  useEffect(() => {
    if (running) { wasRunning.current = true; const t = setInterval(() => void load(), POLL_MS); return () => clearInterval(t); }
    if (wasRunning.current && conn) {
      wasRunning.current = false;
      showToast(conn.last_sync_status === 'success' ? 'success' : 'error',
        conn.last_sync_status === 'success' ? `Google Drive synced (${conn.record_count.toLocaleString()} files).` : (conn.last_sync_message ?? 'Google Drive sync did not finish.'));
    }
  }, [running, conn, load, showToast]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setError(null);
    try { await fn(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(null); }
  };

  const signIn = () => act('connect', async () => { window.location.assign((await googleDriveApi.connect()).auth_url); });

  const openFolder = (parent: string) => act('folders', async () => { setFolders((await googleDriveApi.folders(parent)).folders); });
  const startBrowse = () => { setBrowsing(true); setTrail([]); setFolders(null); setFilter(''); void openFolder('root'); };
  const enter = (f: DriveFolder) => { setTrail((t) => [...t, f]); setFolders(null); setFilter(''); void openFolder(f.id); };
  const jump = (i: number) => { const next = trail.slice(0, i); setTrail(next); setFolders(null); setFilter(''); void openFolder(next.length ? next[next.length - 1].id : 'root'); };
  const choose = (f: DriveFolder) => act('choose', async () => {
    const r = await googleDriveApi.chooseFolder(f.id);
    setState((s) => (s ? { ...s, connection: r.connection } : s)); setBrowsing(false); showToast('success', `Folder "${f.name}" selected.`);
  });
  const sync = () => act('sync', async () => {
    const r = await googleDriveApi.sync();
    setState((s) => (s ? { ...s, connection: r.connection } : s)); showToast('info', 'Sync started.');
  });
  const saveKeys = () => act('keys', async () => {
    setState(await googleDriveApi.saveCredentials(clientId.trim(), clientSecret.trim()));
    setClientId(''); setClientSecret(''); setEditingKeys(false); showToast('success', 'Google app saved. You can sign in now.');
  });
  const removeKeys = () => act('keys', async () => { setState(await googleDriveApi.clearCredentials()); showToast('success', 'Google app credentials removed.'); });
  const copyUri = async () => {
    try { await navigator.clipboard.writeText(state?.redirect_uri ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard unavailable: the URI is selectable text */ }
  };
  const disconnect = () => act('disconnect', async () => { await googleDriveApi.disconnect(); setConfirm(false); showToast('success', 'Google Drive disconnected.'); await load(); });

  const shown = useMemo(() => (folders ?? []).filter((f) => f.name.toLowerCase().includes(filter.trim().toLowerCase())), [folders, filter]);

  const keysRow = state?.credentials.source === 'app' && !editingKeys ? (
    <div className="gd-appkeys">
      <span><KeyRound size={13} aria-hidden /> Google app: <code>{state?.credentials.client_id}</code></span>
      <button className="dbc-btn" onClick={() => setEditingKeys(true)}>Replace</button>
      <button className="dbc-btn" data-variant="danger" onClick={() => void removeKeys()} disabled={busy === 'keys'}>Remove</button>
    </div>
  ) : null;

  if (!state) return <div className="dbc"><ErrorBanner error={error} />{!error && <div className="dbc-skeleton" style={{ minHeight: 160 }} />}</div>;

  // 0 = needs Google app / sign-in, 1 = choose folder, 2 = sync
  const stage = !conn || conn.status !== 'connected' ? 0 : !conn.folder_id ? 1 : 2;
  const steps: Array<[string, string, string, boolean]> = [
    ['1', 'Sign in', conn ? (conn.account_email ?? 'Signed in') : 'Allow read-only access', !!conn && conn.status === 'connected'],
    ['2', 'Choose folder', conn?.folder_name ?? 'Pick one folder', !!conn?.folder_id],
    ['3', 'Sync', conn?.last_sync_at ? `${conn.record_count.toLocaleString()} files indexed` : 'Import the files', conn?.last_sync_status === 'success'],
  ];

  return (
    <div className="dbc gd">
      <section className="gd-hero">
        <div className="gd-hero-copy">
          <span className="gd-eyebrow"><Lock size={12} aria-hidden /> Read-only · You pick the folder</span>
          <h2>Google Drive</h2>
          <p>Turn one folder of documents into searchable intelligence. Nothing in your Drive is ever changed.</p>
          {conn && <Pill value={conn.status} />}
        </div>
        <DriveArt running={running} />
      </section>
      <ErrorBanner error={error} />

      {state.ready && (
        <>
          <div className="gd-rail" aria-hidden><i style={{ width: `${(stage / 2) * 100}%` }} /></div>
          <ol className="gd-flow" aria-label="Steps">
            {steps.map(([n, t, sub, done], i) => (
              <li key={n} data-done={String(done)} data-active={String(stage === i)}>
                <span className="gd-num">{done ? <Check size={15} /> : n}</span>
                <span><strong>{t}</strong><small>{sub}</small></span>
              </li>
            ))}
          </ol>
        </>
      )}

      <div className="gd-layout">
          <div className="gd-main">
      {!state.ready && (
        <div className="gd-card">
          <h3>One-time update needed</h3>
          <p>Google Drive needs a small database update before it can be used. Ask an administrator to run the pending migrations (<code>php artisan migrate</code>), then reload this page.</p>
        </div>
      )}

      {state.ready && (!state.configured || editingKeys) && (
        <div className="gd-card gd-setup">
          <h3>{state.configured ? 'Replace Google app credentials' : 'Connect your Google app'}</h3>
          <p>Create a free Google OAuth app once, then paste its keys here. They are stored encrypted and never shown again.</p>
          <ol className="gd-steps">
            <li>In <strong>Google Cloud console</strong>, enable the <strong>Google Drive API</strong>, then create credentials → <strong>OAuth client ID</strong> → <strong>Web application</strong>.</li>
            <li>
              Add this <strong>Authorized redirect URI</strong>:
              <span className="gd-uri"><code>{state.redirect_uri}</code>
                <button type="button" className="dbc-btn" onClick={() => void copyUri()}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button></span>
            </li>
            <li>Paste the <strong>Client ID</strong> and <strong>Client secret</strong> below.</li>
          </ol>
          {!state.credentials.can_save && <Notice tone="warn">Saving keys needs a one-time database update. Ask an administrator to run the pending migrations (<code>php artisan migrate</code>).</Notice>}
          <form className="gd-keys" onSubmit={(e) => { e.preventDefault(); void saveKeys(); }}>
            <label className="dbc-field"><span>Client ID</span>
              <input type="text" autoComplete="off" spellCheck={false} placeholder="1234567890-abc.apps.googleusercontent.com" value={clientId} onChange={(e) => setClientId(e.target.value)} />
            </label>
            <div className="dbc-field">
              <span>Client secret</span>
              <div className="gd-secret">
                <input type={showSecret ? 'text' : 'password'} autoComplete="new-password" spellCheck={false} aria-label="Client secret" placeholder="GOCSPX-…" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} />
                <button type="button" className="gd-eye" onClick={() => setShowSecret((v) => !v)} aria-label={showSecret ? 'Hide secret' : 'Show secret'}>{showSecret ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              </div>
            </div>
            <div className="dbc-actions">
              <button type="submit" className="dbc-btn dbc-btn-glow" data-variant="primary" disabled={!clientId.trim() || clientSecret.trim().length < 8 || busy === 'keys'}><KeyRound size={14} />{busy === 'keys' ? 'Saving…' : 'Save and continue'}</button>
              {editingKeys && <button type="button" className="dbc-btn" onClick={() => setEditingKeys(false)}>Cancel</button>}
            </div>
            <small className="gd-lock"><Lock size={12} aria-hidden /> Encrypted with your server key. Only you can replace or remove it.</small>
          </form>
        </div>
      )}

      {state.ready && state.configured && !editingKeys && !conn && (
        <div className="gd-card gd-center">
          <h3>Connect your Google account</h3>
          <p>You&apos;ll sign in with Google and allow <strong>read-only</strong> access. Nothing is changed in your Drive, and you choose the folder next.</p>
          <button className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void signIn()} disabled={busy === 'connect'}><LogIn size={15} />{busy === 'connect' ? 'Opening Google…' : 'Sign in with Google'}</button>
        </div>
      )}

      {state.ready && state.configured && !editingKeys && conn && (
        <>
          {conn.status === 'reauthorize' && (
            <Notice tone="warn">Google access expired or was revoked. <button className="dbc-btn" onClick={() => void signIn()}>Reconnect</button></Notice>
          )}
          <div className="gd-card gd-live" data-running={running}>
            <div className="gd-stats">
              <div className="gd-stat"><small>Google account</small><strong>{conn.account_email || '—'}</strong></div>
              <div className="gd-stat"><small>Folder</small><strong>{conn.folder_name ?? 'Not chosen yet'}</strong></div>
              <div className="gd-stat gd-big"><small>Files indexed</small><strong>{files.toLocaleString()}</strong></div>
              <div className="gd-stat"><small>Last sync</small><strong>{formatDate(conn.last_sync_at)}{conn.last_sync_status && conn.last_sync_status !== 'success' ? ` (${conn.last_sync_status})` : ''}</strong></div>
            </div>
            {running && <div className="gd-progress" role="status" aria-label="Sync in progress"><i /></div>}
            {conn.last_sync_status === 'failed' && conn.last_sync_message && <Notice tone="crit">{conn.last_sync_message}</Notice>}
            <div className="dbc-actions">
              <button className="dbc-btn" onClick={startBrowse} disabled={conn.status !== 'connected'}><FolderOpen size={14} />{conn.folder_name ? 'Change folder' : 'Choose folder'}</button>
              <button className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void sync()} disabled={!conn.folder_id || running || conn.status !== 'connected' || !!busy}>
                <RefreshCw size={14} className={running ? 'gd-spin' : undefined} />{running ? 'Syncing…' : 'Sync now'}
              </button>
              <button className="dbc-btn" data-variant="danger" onClick={() => setConfirm(true)} disabled={!!busy}><Unplug size={14} />Disconnect</button>
            </div>
          </div>

          {browsing && (
            <div className="gd-card gd-browser" aria-label="Choose a folder">
              <div className="gd-browser-top">
                <nav className="gd-crumbs" aria-label="Folder path">
                  <button type="button" onClick={() => jump(0)}>My Drive</button>
                  {trail.map((f, i) => <span key={f.id}><ChevronRight size={13} aria-hidden /><button type="button" onClick={() => jump(i + 1)}>{f.name}</button></span>)}
                </nav>
                <label className="gd-find"><Search size={14} aria-hidden /><input type="search" placeholder="Filter folders" aria-label="Filter folders" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
              </div>
              {folders === null && <div className="gd-tiles">{[0, 1, 2, 3].map((i) => <div key={i} className="dbc-skeleton gd-tile-skel" />)}</div>}
              {folders?.length === 0 && <p className="dbc-muted">No sub-folders here.</p>}
              {folders && folders.length > 0 && shown.length === 0 && <p className="dbc-muted">No folder matches “{filter}”.</p>}
              <ul className="gd-tiles">
                {shown.map((f, i) => (
                  <li key={f.id} className="gd-tile" style={{ ['--i' as string]: i }} {...tilt}>
                    <button type="button" className="gd-open" onClick={() => enter(f)} aria-label={`Open ${f.name}`}>
                      <span className="gd-tile-icon"><Folder size={22} aria-hidden /></span>
                      <span className="gd-tile-name">{f.name}</span>
                    </button>
                    <button type="button" className="dbc-btn" onClick={() => void choose(f)} disabled={busy === 'choose'}>Use this folder</button>
                  </li>
                ))}
              </ul>
              <div className="dbc-actions">
                {trail.length > 0 && <button className="dbc-btn" data-variant="primary" onClick={() => void choose(trail[trail.length - 1])} disabled={busy === 'choose'}>Use “{trail[trail.length - 1].name}”</button>}
                <button className="dbc-btn" onClick={() => setBrowsing(false)}>Cancel</button>
              </div>
            </div>
          )}
        </>
      )}

          </div>
        {state.ready && (
        <aside className="gd-aside" aria-label="About this connector">
          <div className="gd-side-card">
            <h4><FolderOpen size={15} aria-hidden /> What gets imported</h4>
            <ul>
              <li>One row per file in the folder you choose</li>
              <li>Docs, Sheets and text files: first 4,000 characters</li>
              <li>PDFs and images: name and details only</li>
              <li>Sub-folders up to 3 levels deep, 2,000 files max</li>
            </ul>
          </div>
          <div className="gd-side-card">
            <h4><ShieldCheck size={15} aria-hidden /> Safety</h4>
            <ul>
              <li>Read-only access. Nothing in Drive is changed</li>
              <li>Your sign-in is encrypted and can be revoked any time</li>
              <li>Only this organization can see the imported files</li>
              <li>Sync runs only when you press Sync now</li>
            </ul>
          </div>
          {keysRow && <div className="gd-side-card"><h4><KeyRound size={15} aria-hidden /> Google app</h4>{keysRow}</div>}
        </aside>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title="Disconnect Google Drive?" confirmLabel="Disconnect" busy={busy === 'disconnect'}
          body={<p>Access is revoked and the stored sign-in is deleted. Files already imported stay in the Brain.</p>}
          onCancel={() => setConfirm(false)} onConfirm={() => void disconnect()}
        />
      )}
    </div>
  );
}
