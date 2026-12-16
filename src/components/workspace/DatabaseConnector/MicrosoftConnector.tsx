import { useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Check, KeyRound, Lock, LogIn, RefreshCw, ShieldCheck, Sparkles, Unplug, SlidersHorizontal } from 'lucide-react';
import { microsoftApi, type MsConnection, type MsService } from '../../../api/microsoft';
import { ConfirmDialog, ErrorBanner, Notice, Pill } from './parts';
import { formatDate } from './helpers';
import { hasScope, scopeSummary } from './msScope';
import { MicrosoftAppRow, MicrosoftKeyForm } from './MicrosoftCredentials';
import { SERVICE_LABEL, useCountUp, useMicrosoft, type MsCallback } from './useMicrosoft';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './Microsoft.css';

export interface MsScopeProps {
  conn: MsConnection; busy: string | null;
  act: (key: string, fn: () => Promise<void>) => Promise<void>;
  onSaved: (c: MsConnection) => void; onCancel: () => void;
}
export interface MsConfig {
  title: string; eyebrow: string; blurb: string; Icon: LucideIcon; signInBlurb: string; permissions: string; itemsLabel: string;
  scopeStepHint: string; disconnectNote: string; aside: Array<{ title: string; Icon: LucideIcon; items: string[] }>;
}

function MsArt({ running, Icon }: { running: boolean; Icon: LucideIcon }) {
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

/** Shared screen for SharePoint and Outlook: sign in, choose a scope, sync. Only the scope picker and copy differ. */
export default function MicrosoftConnector({ service, callback, config, renderScope }: {
  service: MsService; callback: MsCallback; config: MsConfig; renderScope: (p: MsScopeProps) => ReactNode;
}) {
  const ms = useMicrosoft(service, callback);
  const { state, setState, error, migration, busy, act, load, conn, running, setConn, cbNotice, dismissCb, showToast } = ms;
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editingKeys, setEditingKeys] = useState(false);
  const label = SERVICE_LABEL[service];
  const items = useCountUp(conn?.record_count ?? 0);

  const signIn = () => act('connect', async () => { window.location.assign((await microsoftApi.connect(service)).url); });
  const sync = () => act('sync', async () => { setConn(await microsoftApi.sync(service)); showToast('info', 'Sync started.'); });
  const saveKeys = (id: string, secret: string, dir: string) => act('keys', async () => {
    setState(await microsoftApi.saveCredentials(id, secret, dir)); setEditingKeys(false); showToast('success', 'Microsoft app saved. You can sign in now.');
  });
  const removeKeys = () => act('keys', async () => { setState(await microsoftApi.clearCredentials()); showToast('success', 'Microsoft app credentials removed.'); });
  const disconnect = () => act('disconnect', async () => { await microsoftApi.disconnect(service); setConfirm(false); setPicking(false); showToast('success', `${label} disconnected.`); await load(); });

  const header = (
    <section className="gd-hero">
      <div className="gd-hero-copy">
        <span className="gd-eyebrow"><Lock size={12} aria-hidden /> {config.eyebrow}</span>
        <h2>{config.title}</h2>
        <p>{config.blurb}</p>
        {conn && <Pill value={conn.status} />}
      </div>
      <MsArt running={running} Icon={config.Icon} />
    </section>
  );

  if (!state && !migration) {
    return <div className="dbc gd ms">{header}<ErrorBanner error={error} />{error ? <div><button type="button" className="dbc-btn" onClick={() => void load()}>Try again</button></div> : <div className="dbc-skeleton" style={{ minHeight: 160 }} />}</div>;
  }

  const ready = !!state && state.ready && !migration;
  const configured = !!state?.configured;
  const signedIn = !!conn && conn.status !== 'reauthorize';
  const chosen = hasScope(service, conn);
  const summary = scopeSummary(service, conn);
  const stage = !signedIn ? 0 : !chosen ? 1 : 2;
  const steps: Array<[string, string, string, boolean]> = [
    ['1', 'Sign in', conn ? (conn.account_email ?? 'Signed in') : 'Allow read-only access', signedIn],
    ['2', 'Choose scope', summary ?? config.scopeStepHint, chosen],
    ['3', 'Sync', conn?.last_sync_at ? `${(conn.record_count ?? 0).toLocaleString()} ${config.itemsLabel.toLowerCase()}` : 'Import the items', conn?.last_sync_status === 'success'],
  ];
  const canSync = chosen && !running && !!conn && conn.status !== 'reauthorize' && !busy;

  return (
    <div className="dbc gd ms">
      {header}
      <ErrorBanner error={error} />
      {cbNotice === 'denied' && <Notice tone="warn">Microsoft sign-in was cancelled or access was not granted, so nothing was connected. You can try again whenever you are ready. <button type="button" className="dbc-btn" onClick={dismissCb}>Dismiss</button></Notice>}
      {cbNotice === 'error' && <Notice tone="crit">Microsoft sign-in could not be completed. Please try again, and ask your administrator to check the app settings if it keeps failing. <button type="button" className="dbc-btn" onClick={dismissCb}>Dismiss</button></Notice>}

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
            <MicrosoftKeyForm state={state} replacing={configured} busy={busy === 'keys'} permissions={config.permissions} onSave={(a, b, c) => void saveKeys(a, b, c)} onCancel={editingKeys ? () => setEditingKeys(false) : undefined} />
          )}

          {ready && configured && !editingKeys && !conn && (
            <div className="gd-card gd-center">
              <h3>Connect your Microsoft account</h3>
              <p>{config.signInBlurb}</p>
              <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void signIn()} disabled={busy === 'connect'}><LogIn size={15} aria-hidden />{busy === 'connect' ? 'Opening Microsoft…' : 'Sign in with Microsoft'}</button>
            </div>
          )}

          {ready && configured && !editingKeys && conn && (
            <>
              {conn.status === 'reauthorize' && (
                <Notice tone="warn">Microsoft access expired or was revoked{conn.status_message ? ` (${conn.status_message})` : ''}. <button type="button" className="dbc-btn" onClick={() => void signIn()} disabled={busy === 'connect'}>Reconnect</button></Notice>
              )}
              {conn.status === 'error' && <Notice tone="crit">{conn.status_message || `${label} reported a problem. Try syncing again, or change the scope.`}</Notice>}
              <div className="gd-card gd-live" data-running={running}>
                <div className="gd-stats">
                  <div className="gd-stat"><small>Microsoft account</small><strong>{conn.account_email || conn.account_name || '—'}</strong>{conn.account_name && conn.account_email && <small className="ms-sub">{conn.account_name}</small>}</div>
                  <div className="gd-stat"><small>Scope</small><strong>{summary ?? 'Not chosen yet'}</strong></div>
                  <div className="gd-stat gd-big"><small>{config.itemsLabel}</small><strong>{conn.record_count === null ? '—' : items.toLocaleString()}</strong></div>
                  <div className="gd-stat"><small>Last sync</small><strong>{formatDate(conn.last_sync_at)}{conn.last_sync_status && conn.last_sync_status !== 'success' ? ` (${conn.last_sync_status})` : ''}</strong></div>
                </div>
                {running && <div className="gd-progress" role="status" aria-label="Sync in progress"><i /></div>}
                {conn.last_sync_status === 'failed' && conn.last_sync_message && <Notice tone="crit">{conn.last_sync_message}</Notice>}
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
              <div className="gd-side-card"><h4><KeyRound size={15} aria-hidden /> Microsoft app</h4>
                <MicrosoftAppRow state={state} busy={busy === 'keys'} onReplace={() => setEditingKeys(true)} onRemove={() => void removeKeys()} /></div>
            )}
          </aside>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Disconnect ${label}?`} confirmLabel="Disconnect" busy={busy === 'disconnect'}
          body={<p>The stored sign-in is deleted and nothing more is read. {config.disconnectNote}</p>}
          onCancel={() => setConfirm(false)} onConfirm={() => void disconnect()}
        />
      )}
    </div>
  );
}
