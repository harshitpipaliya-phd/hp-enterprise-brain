import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Hash, KeyRound, Lock, LogIn, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, Unplug } from 'lucide-react';
import { slackApi, type SlackChannel, type SlackConnection, type SlackDays, type SlackState } from '../../../api/slack';
import { useToast } from '../../Toast';
import { ConfirmDialog, ErrorBanner, Notice, Pill } from './parts';
import { errorInfo, formatDate, type ErrorInfo } from './helpers';
import { useCountUp } from './useMicrosoft';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './Slack.css';

export const MAX_CHANNELS = 20;
const DAYS: readonly SlackDays[] = [30, 90, 180, 365];
const POLL_MS = 3000;
export type SlackCallback = { status: 'connected' | 'denied' | 'error'; reason?: string } | null;

const REASONS: Record<string, string> = {
  credentials_rejected: 'Slack rejected the Client ID or secret. Replace them below and add the app again.',
  bad_state: 'The sign-in link expired. Start again with Add to Slack.',
  authorization_failed: 'Slack did not complete the sign-in. Please try again.',
};

function SlackArt({ running }: { running: boolean }) {
  return (
    <div className="gd-art" data-running={running} aria-hidden>
      <span className="gd-orb o1" /><span className="gd-orb o2" /><span className="gd-orb o3" />
      <div className="gd-stack">
        <span className="gd-doc d1" /><span className="gd-doc d2" /><span className="gd-doc d3" />
        <span className="gd-folder"><Hash size={34} /></span>
      </div>
      <span className="gd-beam" />
      <span className="gd-shield"><ShieldCheck size={22} /></span>
      <span className="gd-beam b2" />
      <span className="gd-brain"><Sparkles size={24} /></span>
    </div>
  );
}

/** "Connect your Slack app": the secret is write-only and never rendered back. */
function SlackKeyForm({ state, replacing, busy, onSave, onCancel }: {
  state: SlackState; replacing: boolean; busy: boolean; onSave: (clientId: string, secret: string) => void; onCancel?: () => void;
}) {
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyUri = async () => {
    try { await navigator.clipboard.writeText(state.redirect_uri); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the URI is selectable text */ }
  };
  const ready = !!clientId.trim() && secret.trim().length >= 8 && state.credentials.can_save;

  return (
    <div className="gd-card gd-setup">
      <h3>{replacing ? 'Replace Slack app credentials' : 'Connect your Slack app'}</h3>
      <p>Create a free Slack app once, then paste its keys here. The secret is stored encrypted and never shown again.</p>
      <ol className="gd-steps">
        <li>At <strong>api.slack.com/apps</strong> choose <strong>Create New App → From scratch</strong> and pick your workspace.</li>
        <li>
          Under <strong>OAuth &amp; Permissions → Redirect URLs</strong>, add:
          <span className="gd-uri"><code>{state.redirect_uri}</code>
            <button type="button" className="dbc-btn" onClick={() => void copyUri()}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button></span>
        </li>
        <li>Under <strong>Bot Token Scopes</strong>, add <code>channels:read</code> and <code>channels:history</code>.</li>
        <li>Under <strong>Basic Information</strong>, copy the <strong>Client ID</strong> and <strong>Client Secret</strong>.</li>
        <li>Paste them below. After adding the app, invite it to each channel you want to read (<code>/invite @YourApp</code>).</li>
      </ol>
      {!state.credentials.can_save && <Notice tone="warn">Saving keys needs a one-time database update. Ask an administrator to run the pending migrations (<code>php artisan migrate</code>).</Notice>}
      <form className="gd-keys" onSubmit={(e) => { e.preventDefault(); if (ready) onSave(clientId.trim(), secret.trim()); }}>
        <label className="dbc-field"><span>Client ID</span>
          <input type="text" autoComplete="off" spellCheck={false} placeholder="1234567890.1234567890" value={clientId} onChange={(e) => setClientId(e.target.value)} />
        </label>
        <div className="dbc-field">
          <span>Client secret</span>
          <div className="gd-secret">
            <input type={show ? 'text' : 'password'} autoComplete="new-password" spellCheck={false} aria-label="Client secret" placeholder="Paste the secret" value={secret} onChange={(e) => setSecret(e.target.value)} />
            <button type="button" className="gd-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide secret' : 'Show secret'} aria-pressed={show}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          </div>
        </div>
        <div className="dbc-actions">
          <button type="submit" className="dbc-btn dbc-btn-glow" data-variant="primary" disabled={!ready || busy}><KeyRound size={14} />{busy ? 'Saving…' : 'Save and continue'}</button>
          {onCancel && <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>}
        </div>
        <small className="gd-lock"><Lock size={12} aria-hidden /> Encrypted with your server key. Only you can replace or remove it.</small>
      </form>
    </div>
  );
}

/** Choose up to 20 public channels and how far back to read. */
function SlackScope({ conn, busy, act, onSaved, onCancel }: {
  conn: SlackConnection; busy: string | null; act: (key: string, fn: () => Promise<void>) => Promise<void>;
  onSaved: (c: SlackConnection) => void; onCancel: () => void;
}) {
  const [channels, setChannels] = useState<SlackChannel[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() => (conn.scope?.channel_ids ?? []).slice(0, MAX_CHANNELS));
  const [days, setDays] = useState<SlackDays>(() => (DAYS as readonly number[]).includes(conn.scope?.days_back ?? 0) ? (conn.scope?.days_back as SlackDays) : 90);
  const [query, setQuery] = useState('');

  useEffect(() => { void act('channels', async () => { setChannels((await slackApi.channels()).channels ?? []); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const full = picked.length >= MAX_CHANNELS;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_CHANNELS ? p : [...p, id]));
  const shown = (channels ?? []).filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase().replace(/^#/, '')));
  const save = () => void act('scope', async () => { onSaved((await slackApi.setScope({ channel_ids: picked, days_back: days })).connection); });

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose what Slack reads">
      <div className="sl-picker-head">
        <h3>Public channels</h3>
        <span className="sl-count" aria-live="polite" data-full={String(full)}>{picked.length} of {MAX_CHANNELS} selected</span>
      </div>
      <input className="sl-search dbc-input" type="search" aria-label="Search channels" placeholder="Search channels" value={query} onChange={(e) => setQuery(e.target.value)} />
      {channels === null && <div className="gd-tiles" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="dbc-skeleton gd-tile-skel" />)}</div>}
      {channels?.length === 0 && <p className="dbc-muted">No public channels were found in this workspace.</p>}
      {channels && channels.length > 0 && shown.length === 0 && <p className="dbc-muted">No channel matches “{query}”.</p>}
      {shown.length > 0 && (
        <ul className="sl-checks" aria-label="Channels">
          {shown.map((c) => {
            const on = picked.includes(c.id);
            return (
              <li key={c.id} data-on={String(on)}>
                <label>
                  <input type="checkbox" aria-label={c.name} checked={on} disabled={!on && full} onChange={() => toggle(c.id)} />
                  <span className="sl-check-name">#{c.name}</span>
                  <small>{c.num_members === null ? '—' : `${c.num_members.toLocaleString()} members`}</small>
                  {!c.is_member && <small className="sl-warn">Bot not a member. Invite the app to this channel to read it.</small>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {full && <small className="sl-note">You have reached the limit of {MAX_CHANNELS} channels. Untick one to choose another.</small>}

      <div className="sl-option">
        <span id="sl-days-label"><strong>How far back</strong><small>Only messages from this many days are read the first time.</small></span>
        <div className="sl-seg" role="radiogroup" aria-labelledby="sl-days-label">
          {DAYS.map((d) => <button key={d} type="button" role="radio" aria-checked={days === d} data-on={String(days === d)} onClick={() => setDays(d)}>{d} days</button>)}
        </div>
      </div>

      <div className="sl-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Public channels only. Private channels and direct messages are never read.</li>
          <li>Files and attachments are never read; only message text, author and time are kept.</li>
          <li>Messages edited in Slack are re-imported on the next sync.</li>
          <li>Messages deleted in Slack are not removed from the Brain.</li>
        </ul>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={save} disabled={picked.length === 0 || busy === 'scope'}>{busy === 'scope' ? 'Saving…' : 'Use this scope'}</button>
        <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
        {picked.length === 0 && channels && channels.length > 0 && <small className="sl-note">Tick at least one channel.</small>}
      </div>
    </div>
  );
}

const scopeSummary = (c: SlackConnection | null): string | null => {
  const n = c?.scope?.channel_ids?.length ?? 0;
  return n > 0 ? `${n} channel${n === 1 ? '' : 's'} · last ${c?.scope?.days_back ?? 90} days` : null;
};

export default function Slack({ callback = null }: { callback?: SlackCallback }) {
  const { showToast } = useToast();
  const [state, setState] = useState<SlackState | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [cbNotice, setCbNotice] = useState<SlackCallback>(callback && callback.status !== 'connected' ? callback : null);
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editingKeys, setEditingKeys] = useState(false);
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try { const s = await slackApi.state(); setState(s); setError(null); if (s.ready) setMigration(false); }
    catch (e) { const info = errorInfo(e); if (info.code === 'migration_pending') setMigration(true); else setError(info); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (callback?.status === 'connected') showToast('success', 'Slack app added. Next, choose the channels to read.'); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const conn = state?.connection ?? null;
  const running = conn?.status === 'syncing' || conn?.last_sync_status === 'running';
  const setConn = useCallback((c: SlackConnection) => setState((s) => (s ? { ...s, connection: c } : s)), []);

  useEffect(() => {
    if (running) { wasRunning.current = true; const t = setInterval(() => void load(), POLL_MS); return () => clearInterval(t); }
    if (wasRunning.current && conn) {
      wasRunning.current = false;
      const ok = conn.last_sync_status === 'success' && conn.status !== 'error';
      showToast(ok ? 'success' : 'error', ok ? `Slack synced (${(conn.record_count ?? 0).toLocaleString()} messages).` : (conn.last_sync_message ?? conn.status_message ?? 'Slack sync did not finish.'));
    }
  }, [running, conn, load, showToast]);

  /** Runs an action; 409 migration_pending becomes the plain notice, not_configured re-reads state to show the key form. */
  const act = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setError(null);
    try { await fn(); }
    catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else { setError(info); if (info.code === 'not_configured') await load(); }
    } finally { setBusy(null); }
  }, [load]);

  const items = useCountUp(conn?.record_count ?? 0);
  const signIn = () => act('connect', async () => { window.location.assign((await slackApi.connect()).url); });
  const sync = () => act('sync', async () => { setConn((await slackApi.sync()).connection); showToast('info', 'Sync started.'); });
  const saveKeys = (id: string, secret: string) => act('keys', async () => { setState(await slackApi.saveCredentials(id, secret)); setEditingKeys(false); showToast('success', 'Slack app saved. You can add it to Slack now.'); });
  const removeKeys = () => act('keys', async () => { setState(await slackApi.clearCredentials()); showToast('success', 'Slack app credentials removed.'); });
  const disconnect = () => act('disconnect', async () => { await slackApi.disconnect(); setConfirm(false); setPicking(false); showToast('success', 'Slack disconnected.'); await load(); });

  const header = (
    <section className="gd-hero">
      <div className="gd-hero-copy">
        <span className="gd-eyebrow"><Lock size={12} aria-hidden /> Read-only · Public channels you pick</span>
        <h2>Slack</h2>
        <p>Bring conversations from the public channels you choose into searchable intelligence. Nothing in your workspace is ever changed.</p>
        {conn && <Pill value={conn.status} />}
      </div>
      <SlackArt running={running} />
    </section>
  );

  if (!state && !migration) {
    return <div className="dbc gd sl">{header}<ErrorBanner error={error} />{error ? <div><button type="button" className="dbc-btn" onClick={() => void load()}>Try again</button></div> : <div className="dbc-skeleton" style={{ minHeight: 160 }} />}</div>;
  }

  const ready = !!state && state.ready && !migration;
  const configured = !!state?.configured;
  const signedIn = !!conn && conn.status !== 'reauthorize';
  const summary = scopeSummary(conn);
  const chosen = !!summary;
  const stage = !signedIn ? 0 : !chosen ? 1 : 2;
  const steps: Array<[string, string, string, boolean]> = [
    ['1', 'Add to Slack', conn ? (conn.account_name ?? 'Added') : 'Allow read-only access', signedIn],
    ['2', 'Choose channels', summary ?? 'Pick public channels', chosen],
    ['3', 'Sync', conn?.last_sync_at ? `${(conn.record_count ?? 0).toLocaleString()} messages` : 'Import the messages', conn?.last_sync_status === 'success'],
  ];
  const canSync = chosen && !running && !!conn && conn.status !== 'reauthorize' && !busy;

  return (
    <div className="dbc gd sl">
      {header}
      <ErrorBanner error={error} />
      {cbNotice?.status === 'denied' && <Notice tone="warn">Adding the app to Slack was cancelled or not allowed, so nothing was connected. You can try again whenever you are ready. <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>Dismiss</button></Notice>}
      {cbNotice?.status === 'error' && <Notice tone="crit">Slack sign-in could not be completed. {(cbNotice.reason && REASONS[cbNotice.reason]) || 'Please try again, and ask your administrator to check the Slack app settings if it keeps failing.'} <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>Dismiss</button></Notice>}

      {ready && (
        <>
          <div className="gd-rail" aria-hidden><i style={{ width: `${(stage / 2) * 100}%` }} /></div>
          <ol className="gd-flow" aria-label="Steps">
            {steps.map(([n, t, sub, done], i) => (
              <li key={n} data-done={String(done)} data-active={String(stage === i)}>
                <span className="gd-num">{done ? <Check size={15} aria-hidden /> : n}</span>
                <span><strong>{t}</strong><small>{sub}</small></span>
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
              <p>Slack needs a small database update before it can be used. Ask your administrator to run <code>php artisan migrate</code>, then reload this page.</p>
            </div>
          )}

          {ready && state && (!configured || editingKeys) && (
            <SlackKeyForm state={state} replacing={configured} busy={busy === 'keys'} onSave={(a, b) => void saveKeys(a, b)} onCancel={editingKeys ? () => setEditingKeys(false) : undefined} />
          )}

          {ready && configured && !editingKeys && !conn && (
            <div className="gd-card gd-center">
              <h3>Add the app to your Slack workspace</h3>
              <p>You will approve read-only access to public channels in Slack. Nothing is posted or changed, and you choose which channels to read next.</p>
              <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void signIn()} disabled={busy === 'connect'}><LogIn size={15} aria-hidden />{busy === 'connect' ? 'Opening Slack…' : 'Add to Slack'}</button>
            </div>
          )}

          {ready && configured && !editingKeys && conn && (
            <>
              {conn.status === 'reauthorize' && (
                <Notice tone="warn">Slack access expired or was revoked{conn.status_message ? ` (${conn.status_message})` : ''}. <button type="button" className="dbc-btn" onClick={() => void signIn()} disabled={busy === 'connect'}>Reconnect</button></Notice>
              )}
              {conn.status === 'error' && <Notice tone="crit">{conn.status_message || 'Slack reported a problem. Try syncing again, or change the channels.'}</Notice>}
              <div className="gd-card gd-live" data-running={running}>
                <div className="gd-stats">
                  <div className="gd-stat"><small>Workspace</small><strong className="sl-sub">{conn.account_name || '—'}</strong></div>
                  <div className="gd-stat"><small>Scope</small><strong>{summary ?? 'Not chosen yet'}</strong></div>
                  <div className="gd-stat gd-big"><small>Messages indexed</small><strong>{conn.record_count === null ? '—' : items.toLocaleString()}</strong></div>
                  <div className="gd-stat"><small>Last sync</small><strong>{formatDate(conn.last_sync_at)}{conn.last_sync_status && conn.last_sync_status !== 'success' ? ` (${conn.last_sync_status})` : ''}</strong></div>
                </div>
                {running && <div className="gd-progress" role="status" aria-label="Sync in progress"><i /></div>}
                {conn.last_sync_status === 'failed' && conn.last_sync_message && <Notice tone="crit">{conn.last_sync_message}</Notice>}
                {conn.last_sync_status === 'success' && conn.last_sync_message && <small className="sl-note">{conn.last_sync_message}</small>}
                <div className="dbc-actions">
                  <button type="button" className="dbc-btn" onClick={() => setPicking(true)} disabled={conn.status === 'reauthorize' || running}><SlidersHorizontal size={14} aria-hidden />{chosen ? 'Change scope' : 'Choose channels'}</button>
                  <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void sync()} disabled={!canSync}>
                    <RefreshCw size={14} aria-hidden className={running ? 'gd-spin' : undefined} />{running ? 'Syncing…' : 'Sync now'}
                  </button>
                  <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirm(true)} disabled={!!busy}><Unplug size={14} aria-hidden />Disconnect</button>
                </div>
                {!chosen && conn.status !== 'reauthorize' && <small className="sl-note">Choose channels first. Sync stays off until you do.</small>}
              </div>
              {picking && conn.status !== 'reauthorize' && (
                <SlackScope conn={conn} busy={busy} act={act} onCancel={() => setPicking(false)}
                  onSaved={(c) => { setConn(c); setPicking(false); showToast('success', 'Scope saved. You can sync now.'); }} />
              )}
            </>
          )}
        </div>
        {ready && state && (
          <aside className="gd-aside" aria-label="About this connector">
            <div className="gd-side-card">
              <h4><Hash size={15} aria-hidden /> What gets imported</h4>
              <ul>
                <li>Messages and thread replies from the public channels you tick (up to {MAX_CHANNELS})</li>
                <li>Text, author and time only. No files or attachments</li>
                <li>The Slack app must be invited to a channel to read it</li>
              </ul>
            </div>
            <div className="gd-side-card">
              <h4><ShieldCheck size={15} aria-hidden /> Safety</h4>
              <ul>
                <li>Read-only. Nothing in Slack is changed</li>
                <li>Private channels and direct messages are out of scope</li>
                <li>Your token is encrypted and removed when you disconnect</li>
                <li>Sync runs only when you press Sync now</li>
              </ul>
            </div>
            {state.credentials.source && (
              <div className="gd-side-card"><h4><KeyRound size={15} aria-hidden /> Slack app</h4>
                <div className="gd-appkeys">
                  <span><KeyRound size={13} aria-hidden /> App ID: <code>{state.credentials.client_id}</code></span>
                  <button type="button" className="dbc-btn" onClick={() => setEditingKeys(true)}>Replace</button>
                  <button type="button" className="dbc-btn" data-variant="danger" onClick={() => void removeKeys()} disabled={busy === 'keys'}>Remove</button>
                </div></div>
            )}
          </aside>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title="Disconnect Slack?" confirmLabel="Disconnect" busy={busy === 'disconnect'}
          body={<p>The stored token is revoked where possible and deleted, and nothing more is read. Messages already imported stay in the Brain.</p>}
          onCancel={() => setConfirm(false)} onConfirm={() => void disconnect()}
        />
      )}
    </div>
  );
}
