import { useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Check, Copy, Eye, EyeOff, KeyRound, Lock, LogIn, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, Unplug } from 'lucide-react';
import { googleWorkspaceApi, type GwsConnection, type GwsService, type GwsState } from '../../../api/googleWorkspace';
import { googleDriveApi } from '../../../api/googleDrive';
import { ConfirmDialog, ErrorBanner, Notice, Pill } from './parts';
import { formatDate } from './helpers';
import { GWS_LABEL, gwsHasScope, gwsScopeSummary, useGoogleWorkspace, type GwsCallbackProp } from './useGoogleWorkspace';
import { useCountUp } from './useMicrosoft';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './Microsoft.css';
import './GoogleWorkspace.css';

export interface GwsScopeProps {
  conn: GwsConnection; busy: string | null;
  act: (key: string, fn: () => Promise<void>) => Promise<void>;
  onSaved: (c: GwsConnection) => void; onCancel: () => void;
}
export interface GwsConfig {
  title: string; eyebrow: string; blurb: string; Icon: LucideIcon; signInBlurb: string; api: string; itemsLabel: string;
  scopeStepHint: string; aside: Array<{ title: string; Icon: LucideIcon; items: string[] }>;
}

function GwsArt({ running, Icon }: { running: boolean; Icon: LucideIcon }) {
  return (
    <div className="gd-art" data-running={running} aria-hidden>
      <span className="gd-orb o1" /><span className="gd-orb o2" /><span className="gd-orb o3" />
      <div className="gd-stack">
        <span className="gd-doc d1" /><span className="gd-doc d2" /><span className="gd-doc d3" />
        <span className="gd-folder"><Icon size={34} /></span>
      </div>
      <span className="gd-beam" />
      <span className="gd-shield"><ShieldCheck size={22} /></span>
      <span className="gd-beam b2" />
      <span className="gd-brain"><Sparkles size={24} /></span>
    </div>
  );
}

/** The Google app keys are the organization's existing ones (Google Drive connector): saved through the Drive endpoint. The secret is write-only. */
function GoogleKeyForm({ state, replacing, busy, config, onSave, onCancel }: {
  state: GwsState; replacing: boolean; busy: boolean; config: GwsConfig; onSave: (id: string, secret: string) => void; onCancel?: () => void;
}) {
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyUri = async () => {
    try { await navigator.clipboard.writeText(state.redirect_uri); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the URI is selectable text */ }
  };
  const ok = !!clientId.trim() && secret.trim().length >= 8;

  return (
    <div className="gd-card gd-setup">
      <h3>{replacing ? 'Replace Google app keys' : 'Enter your Google app keys'}</h3>
      <p>Gmail, Google Calendar and Google Drive share one Google OAuth app. If you already connected Google Drive, these keys are already saved and you will not see this form. The secret is stored encrypted and never shown again.</p>
      <ol className="gd-steps">
        <li>In <strong>Google Cloud console</strong>, enable the <strong>{config.api}</strong>, then create credentials → <strong>OAuth client ID</strong> → <strong>Web application</strong>.</li>
        <li>
          Add this <strong>Authorized redirect URI</strong> to the app:
          <span className="gd-uri"><code>{state.redirect_uri}</code>
            <button type="button" className="dbc-btn" onClick={() => void copyUri()}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button></span>
        </li>
        <li>Paste the <strong>Client ID</strong> and <strong>Client secret</strong> below.</li>
      </ol>
      <form className="gd-keys" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(clientId.trim(), secret.trim()); }}>
        <label className="dbc-field"><span>Client ID</span>
          <input type="text" autoComplete="off" spellCheck={false} placeholder="1234567890-abc.apps.googleusercontent.com" value={clientId} onChange={(e) => setClientId(e.target.value)} />
        </label>
        <div className="dbc-field">
          <span>Client secret</span>
          <div className="gd-secret">
            <input type={show ? 'text' : 'password'} autoComplete="new-password" spellCheck={false} aria-label="Client secret" placeholder="GOCSPX-…" value={secret} onChange={(e) => setSecret(e.target.value)} />
            <button type="button" className="gd-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide secret' : 'Show secret'} aria-pressed={show}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          </div>
        </div>
        <div className="dbc-actions">
          <button type="submit" className="dbc-btn dbc-btn-glow" data-variant="primary" disabled={!ok || busy}><KeyRound size={14} />{busy ? 'Saving…' : 'Save and continue'}</button>
          {onCancel && <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>}
        </div>
        <small className="gd-lock"><Lock size={12} aria-hidden /> Encrypted with your server key. Only you can replace or remove it.</small>
      </form>
    </div>
  );
}

const CB_REASON: Record<string, string> = {
  bad_state: 'The sign-in link expired. Start again.', authorization_failed: 'Google did not complete the sign-in.',
  credentials_rejected: 'Google rejected the app keys.', migration_pending: 'A database update is pending.', not_configured: 'Google app keys are missing.',
};

/** Shared screen for Gmail and Google Calendar: sign in, choose a scope, sync. Only the scope picker and copy differ. */
export default function GoogleWorkspaceConnector({ service, callback, config, renderScope }: {
  service: GwsService; callback: GwsCallbackProp; config: GwsConfig; renderScope: (p: GwsScopeProps) => ReactNode;
}) {
  const gw = useGoogleWorkspace(service, callback);
  const { state, error, migration, busy, act, load, conn, running, setConn, cbNotice, dismissCb, showToast } = gw;
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editingKeys, setEditingKeys] = useState(false);
  const label = GWS_LABEL[service];
  const items = useCountUp(conn?.record_count ?? 0);

  const signIn = () => act('connect', async () => { window.location.assign((await googleWorkspaceApi.connect(service)).url); });
  const sync = () => act('sync', async () => { setConn(await googleWorkspaceApi.sync(service)); showToast('info', 'Sync started.'); });
  const saveKeys = (id: string, secret: string) => act('keys', async () => {
    await googleDriveApi.saveCredentials(id, secret); setEditingKeys(false); await load(); showToast('success', 'Google app keys saved. You can sign in now.');
  });
  const disconnect = () => act('disconnect', async () => { await googleWorkspaceApi.disconnect(service); setConfirm(false); setPicking(false); showToast('success', `${label} disconnected.`); await load(); });

  const header = (
    <section className="gd-hero">
      <div className="gd-hero-copy">
        <span className="gd-eyebrow"><Lock size={12} aria-hidden /> {config.eyebrow}</span>
        <h2>{config.title}</h2>
        <p>{config.blurb}</p>
        {conn && <Pill value={conn.status} />}
      </div>
      <GwsArt running={running} Icon={config.Icon} />
    </section>
  );

  if (!state && !migration) {
    return <div className="dbc gd ms gws">{header}<ErrorBanner error={error} />{error ? <div><button type="button" className="dbc-btn" onClick={() => void load()}>Try again</button></div> : <div className="dbc-skeleton" style={{ minHeight: 160 }} />}</div>;
  }

  const ready = !!state && state.ready && !migration;
  const configured = !!state?.configured;
  const signedIn = !!conn && conn.status !== 'reauthorize';
  const chosen = gwsHasScope(service, conn);
  const summary = gwsScopeSummary(service, conn);
  const stage = !signedIn ? 0 : !chosen ? 1 : 2;
  const steps: Array<[string, string, string, boolean]> = [
    ['1', 'Sign in', conn ? (conn.account_email ?? 'Signed in') : 'Allow read-only access', signedIn],
    ['2', 'Choose scope', summary ?? config.scopeStepHint, chosen],
    ['3', 'Sync', conn?.last_sync_at ? `${(conn.record_count ?? 0).toLocaleString()} ${config.itemsLabel.toLowerCase()}` : 'Import the items', conn?.last_sync_status === 'success'],
  ];
  const canSync = chosen && !running && !!conn && conn.status !== 'reauthorize' && !busy;

  return (
    <div className="dbc gd ms gws">
      {header}
      <ErrorBanner error={error} />
      {cbNotice?.status === 'denied' && <Notice tone="warn">Google sign-in was cancelled or access was not granted, so nothing was connected. You can try again whenever you are ready. <button type="button" className="dbc-btn" onClick={dismissCb}>Dismiss</button></Notice>}
      {cbNotice?.status === 'error' && (
        <Notice tone="crit">Google sign-in could not be completed. Please try again, and ask your administrator to check the Google app settings (including the redirect URI) if it keeps failing.
          {cbNotice.reason && <> <span className="gws-reason">({CB_REASON[cbNotice.reason] ?? cbNotice.reason})</span></>} <button type="button" className="dbc-btn" onClick={dismissCb}>Dismiss</button></Notice>
      )}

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
              <p>{label} needs a small database update before it can be used. Ask your administrator to run <code>php artisan migrate</code>, then reload this page.</p>
            </div>
          )}

          {ready && state && (!configured || editingKeys) && (
            <GoogleKeyForm state={state} replacing={configured} busy={busy === 'keys'} config={config} onSave={(a, b) => void saveKeys(a, b)} onCancel={editingKeys ? () => setEditingKeys(false) : undefined} />
          )}

          {ready && configured && !editingKeys && !conn && (
            <div className="gd-card gd-center">
              <h3>Connect your Google account</h3>
              <p>{config.signInBlurb}</p>
              <div className="gws-share">
                <small className="ms-note">The Google app must list this redirect URI: <code>{state?.redirect_uri}</code></small>
              </div>
              <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void signIn()} disabled={busy === 'connect'}><LogIn size={15} aria-hidden />{busy === 'connect' ? 'Opening Google…' : 'Sign in with Google'}</button>
            </div>
          )}

          {ready && configured && !editingKeys && conn && (
            <>
              {conn.status === 'reauthorize' && (
                <Notice tone="warn">Google access expired or was revoked{conn.status_message ? ` (${conn.status_message})` : ''}. <button type="button" className="dbc-btn" onClick={() => void signIn()} disabled={busy === 'connect'}>Reconnect</button></Notice>
              )}
              {conn.status === 'error' && <Notice tone="crit">{conn.status_message || `${label} reported a problem. Try syncing again, or change the scope.`}</Notice>}
              <div className="gd-card gd-live" data-running={running}>
                <div className="gd-stats">
                  <div className="gd-stat"><small>Google account</small><strong>{conn.account_email || conn.account_name || '—'}</strong>{conn.account_name && conn.account_email && <small className="ms-sub">{conn.account_name}</small>}</div>
                  <div className="gd-stat"><small>Scope</small><strong>{summary ?? 'Not chosen yet'}</strong></div>
                  <div className="gd-stat gd-big"><small>{config.itemsLabel}</small><strong>{conn.record_count === null ? '—' : items.toLocaleString()}</strong></div>
                  <div className="gd-stat"><small>Last sync</small><strong>{formatDate(conn.last_sync_at)}{conn.last_sync_status && conn.last_sync_status !== 'success' ? ` (${conn.last_sync_status})` : ''}</strong></div>
                </div>
                {running && <div className="gd-progress" role="status" aria-label="Sync in progress"><i /></div>}
                {conn.last_sync_status === 'failed' && conn.last_sync_message && <Notice tone="crit">{conn.last_sync_message}</Notice>}
                {conn.last_sync_status !== 'failed' && conn.last_sync_message && <small className="ms-note">{conn.last_sync_message}</small>}
                <div className="dbc-actions">
                  <button type="button" className="dbc-btn" onClick={() => setPicking(true)} disabled={conn.status === 'reauthorize' || running}><SlidersHorizontal size={14} aria-hidden />{chosen ? 'Change scope' : 'Choose scope'}</button>
                  <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void sync()} disabled={!canSync}>
                    <RefreshCw size={14} aria-hidden className={running ? 'gd-spin' : undefined} />{running ? 'Syncing…' : 'Sync now'}
                  </button>
                  <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirm(true)} disabled={!!busy}><Unplug size={14} aria-hidden />Disconnect</button>
                </div>
                {!chosen && conn.status !== 'reauthorize' && <small className="ms-note">Choose a scope first. Sync stays off until you do.</small>}
              </div>
              {picking && conn.status !== 'reauthorize' && renderScope({
                conn, busy, act, onCancel: () => setPicking(false),
                onSaved: (c) => { setConn(c); setPicking(false); showToast('success', 'Scope saved. You can sync now.'); },
              })}
            </>
          )}
        </div>
        {ready && state && (
          <aside className="gd-aside" aria-label="About this connector">
            {config.aside.map(({ title, Icon, items: list }) => (
              <div key={title} className="gd-side-card">
                <h4><Icon size={15} aria-hidden /> {title}</h4>
                <ul>{list.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            {state.credentials.source && (
              <div className="gd-side-card"><h4><KeyRound size={15} aria-hidden /> Google app</h4>
                {state.credentials.source === 'app' ? (
                  <div className="gd-appkeys">
                    <span><KeyRound size={13} aria-hidden /> App ID: <code>{state.credentials.client_id}</code></span>
                    <button type="button" className="dbc-btn" onClick={() => setEditingKeys(true)}>Replace</button>
                  </div>
                ) : <p className="ms-note">Provided by server configuration. Ask an administrator to change it.</p>}
                <small className="ms-note">Shared with the Google Drive connector.</small>
              </div>
            )}
          </aside>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Disconnect ${label}?`} confirmLabel="Disconnect" busy={busy === 'disconnect'}
          body={<p>The stored sign-in is deleted and nothing more is read. Items already imported stay in the Brain. To remove this app&apos;s access entirely, use your Google Account&apos;s third-party access page.</p>}
          onCancel={() => setConfirm(false)} onConfirm={() => void disconnect()}
        />
      )}
    </div>
  );
}
