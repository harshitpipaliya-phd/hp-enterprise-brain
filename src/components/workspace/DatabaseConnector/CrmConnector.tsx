import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Briefcase, Check, Copy, Eye, EyeOff, KeyRound, Lock, LogIn,
  RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, Unplug,
} from 'lucide-react';
import {
  crmApi,
  type CrmConnection,
  type CrmCredentialsBody,
  type CrmDays,
  type CrmServiceId,
  type CrmServiceState,
  type CrmState,
  type SalesforceEnv,
  type ZohoDc,
} from '../../../api/crm';
import { useToast } from '../../Toast';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import { errorInfo, formatDate, type ErrorInfo } from './helpers';
import { useCountUp } from './useMicrosoft';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './Slack.css';

const DAYS: readonly CrmDays[] = [30, 90, 180, 365];
const POLL_MS = 3000;

export type CrmCallback = { status: 'connected' | 'denied' | 'error'; reason?: string } | null;

export interface CrmObjectOption {
  id: string;
  label: string;
  hint: string;
}

export interface CrmConnectorConfig {
  service: CrmServiceId;
  title: string;
  eyebrow: string;
  blurb: string;
  signInLabel: string;
  signInBlurb: string;
  setupTitle: string;
  setupBlurb: string;
  setupSteps: string[];
  scopesLabel: string;
  allowedObjects: CrmObjectOption[];
  optionKind?: 'salesforce_env' | 'zoho_dc';
}

const ZOHO_DCS: Array<{ value: ZohoDc; label: string }> = [
  { value: 'com', label: 'US (.com)' },
  { value: 'in', label: 'India (.in)' },
  { value: 'eu', label: 'Europe (.eu)' },
  { value: 'com.au', label: 'Australia (.com.au)' },
  { value: 'jp', label: 'Japan (.jp)' },
  { value: 'ca', label: 'Canada (.ca)' },
  { value: 'sa', label: 'Saudi Arabia (.sa)' },
];

const REASONS: Record<string, string> = {
  credentials_rejected: 'The CRM rejected the Client ID or secret. Replace them below and connect again.',
  bad_state: 'The sign-in link expired or was invalid. Start again from Connect.',
  invalid_instance_url: 'The CRM returned an unexpected or disallowed API host.',
  authorization_failed: 'Sign-in could not be completed. Please try again.',
};

function CrmArt({ running }: { running: boolean }) {
  return (
    <div className="gd-art" data-running={running} aria-hidden>
      <span className="gd-orb o1" /><span className="gd-orb o2" /><span className="gd-orb o3" />
      <div className="gd-stack">
        <span className="gd-doc d1" /><span className="gd-doc d2" /><span className="gd-doc d3" />
        <span className="gd-folder"><Briefcase size={34} /></span>
      </div>
      <span className="gd-beam" />
      <span className="gd-shield"><ShieldCheck size={22} /></span>
      <span className="gd-beam b2" />
      <span className="gd-brain"><Sparkles size={24} /></span>
    </div>
  );
}

function CrmKeyForm({ config, redirectUri, svcState, replacing, busy, onSave, onCancel }: {
  config: CrmConnectorConfig;
  redirectUri: string;
  svcState: CrmServiceState;
  replacing: boolean;
  busy: boolean;
  onSave: (body: CrmCredentialsBody) => void;
  onCancel?: () => void;
}) {
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [env, setEnv] = useState<SalesforceEnv>(svcState.credentials.options.env ?? 'login');
  const [dc, setDc] = useState<ZohoDc>(svcState.credentials.options.dc ?? 'com');
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* selectable fallback */
    }
  };

  const ready = !!clientId.trim() && secret.trim().length >= 8 && svcState.credentials.can_save;

  const submit = () => {
    if (!ready) return;
    const body: CrmCredentialsBody = { client_id: clientId.trim(), client_secret: secret.trim() };
    if (config.optionKind === 'salesforce_env') body.env = env;
    if (config.optionKind === 'zoho_dc') body.dc = dc;
    onSave(body);
  };

  return (
    <div className="gd-card gd-setup">
      <h3>{replacing ? `Replace ${config.title} app credentials` : config.setupTitle}</h3>
      <p>{config.setupBlurb}</p>
      <ol className="gd-steps">
        {config.setupSteps.map((step, idx) => <li key={idx}>{step}</li>)}
        <li>
          Set the OAuth <strong>Redirect URL</strong> to:
          <span className="gd-uri">
            <code>{redirectUri}</code>
            <button type="button" className="dbc-btn" onClick={() => void copyUri()}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </span>
        </li>
        <li>Configure read-only scopes: <code>{config.scopesLabel}</code>.</li>
      </ol>
      {!svcState.credentials.can_save && (
        <Notice tone="warn">Saving keys needs a one-time database update. Ask an administrator to run <code>php artisan migrate</code>.</Notice>
      )}
      <form className="gd-keys" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {config.optionKind === 'salesforce_env' && (
          <Field label="Salesforce environment" hint="Use Production for login.salesforce.com or Sandbox for test.salesforce.com.">
            <select aria-label="Salesforce environment" value={env} onChange={(e) => setEnv(e.target.value as SalesforceEnv)}>
              <option value="login">Production (login.salesforce.com)</option>
              <option value="test">Sandbox (test.salesforce.com)</option>
            </select>
          </Field>
        )}
        {config.optionKind === 'zoho_dc' && (
          <Field label="Zoho data centre" hint="Matches your Zoho accounts and zohoapis region.">
            <select aria-label="Zoho data centre" value={dc} onChange={(e) => setDc(e.target.value as ZohoDc)}>
              {ZOHO_DCS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </Field>
        )}
        <label className="dbc-field">
          <span>Client ID</span>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste the OAuth Client ID"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          />
        </label>
        <div className="dbc-field">
          <span>Client secret</span>
          <div className="gd-secret">
            <input
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              spellCheck={false}
              aria-label="Client secret"
              placeholder="Paste the secret"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
            <button
              type="button"
              className="gd-eye"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? 'Hide secret' : 'Show secret'}
              aria-pressed={show}
            >
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>
        <div className="dbc-actions">
          <button type="submit" className="dbc-btn dbc-btn-glow" data-variant="primary" disabled={!ready || busy}>
            <KeyRound size={14} />{busy ? 'Saving…' : 'Save and continue'}
          </button>
          {onCancel && <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>}
        </div>
        <small className="gd-lock"><Lock size={12} aria-hidden /> Encrypted with your server key. Only you can replace or remove it.</small>
      </form>
    </div>
  );
}

function CrmScopePicker({ config, conn, busy, act, onSaved, onCancel }: {
  config: CrmConnectorConfig;
  conn: CrmConnection;
  busy: string | null;
  act: (key: string, fn: () => Promise<void>) => Promise<void>;
  onSaved: (c: CrmConnection) => void;
  onCancel: () => void;
}) {
  const [picked, setPicked] = useState<string[]>(() => conn.scope?.objects ?? []);
  const [days, setDays] = useState<CrmDays>(() => (
    (DAYS as readonly number[]).includes(conn.scope?.days_back ?? 0) ? (conn.scope?.days_back as CrmDays) : 90
  ));

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const save = () => void act('scope', async () => {
    onSaved((await crmApi.setScope(config.service, { objects: picked, days_back: days })).connection);
  });

  return (
    <div className="gd-card gd-browser" role="group" aria-label={`Choose what ${config.title} reads`}>
      <div className="sl-picker-head">
        <h3>CRM objects</h3>
        <span className="sl-count" aria-live="polite">{picked.length} of {config.allowedObjects.length} selected</span>
      </div>
      <ul className="sl-checks" aria-label="CRM objects">
        {config.allowedObjects.map((o) => {
          const on = picked.includes(o.id);
          return (
            <li key={o.id} data-on={String(on)}>
              <label>
                <input type="checkbox" aria-label={o.label} checked={on} onChange={() => toggle(o.id)} />
                <span className="sl-check-name">{o.label}</span>
                <small>{o.hint}</small>
              </label>
            </li>
          );
        })}
      </ul>

      <div className="sl-option">
        <span id="crm-days-label">
          <strong>How far back</strong>
          <small>Only records modified within this window are read the first time.</small>
        </span>
        <div className="sl-seg" role="radiogroup" aria-labelledby="crm-days-label">
          {DAYS.map((d) => (
            <button key={d} type="button" role="radio" aria-checked={days === d} data-on={String(days === d)} onClick={() => setDays(d)}>
              {d} days
            </button>
          ))}
        </div>
      </div>

      <div className="sl-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Privacy-first: email, phone, address, and personal contact names are never stored.</li>
          <li>Only safe normalized fields (title/name, stage, owner, amount, modified time, capped excerpt) are imported.</li>
          <li>Read-only access. Nothing in {config.title} is modified.</li>
          <li>Records deleted in {config.title} are not removed from the Brain.</li>
        </ul>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={save} disabled={picked.length === 0 || busy === 'scope'}>
          {busy === 'scope' ? 'Saving…' : 'Use this scope'}
        </button>
        <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
        {picked.length === 0 && <small className="sl-note">Select at least one object.</small>}
      </div>
    </div>
  );
}

const scopeSummary = (c: CrmConnection | null): string | null => {
  const objs = c?.scope?.objects ?? [];
  return objs.length > 0 ? `${objs.join(', ')} · last ${c?.scope?.days_back ?? 90} days` : null;
};

export default function CrmConnector({ config, callback = null }: { config: CrmConnectorConfig; callback?: CrmCallback }) {
  const { showToast } = useToast();
  const [state, setState] = useState<CrmState | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [cbNotice, setCbNotice] = useState<CrmCallback>(callback && callback.status !== 'connected' ? callback : null);
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editingKeys, setEditingKeys] = useState(false);
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try {
      const s = await crmApi.state();
      setState(s);
      setError(null);
      if (s.ready) setMigration(false);
    } catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else setError(info);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (callback?.status === 'connected') showToast('success', `${config.title} connected. Choose which objects to sync next.`);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const svcState = state?.services?.[config.service] ?? null;
  const conn = svcState?.connection ?? null;
  const running = conn?.status === 'syncing' || conn?.last_sync_status === 'running';

  const setConn = useCallback((c: CrmConnection) => {
    setState((s) => (s ? {
      ...s,
      services: { ...s.services, [config.service]: { ...s.services[config.service], connection: c } },
    } : s));
  }, [config.service]);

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
        ok ? `${config.title} synced (${(conn.record_count ?? 0).toLocaleString()} records).` : (conn.last_sync_message ?? conn.status_message ?? `${config.title} sync did not finish.`),
      );
    }
  }, [running, conn, load, showToast, config.title]);

  const act = useCallback(async (key: string, fn: () => Promise<void>) => {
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
  }, [load]);

  const items = useCountUp(conn?.record_count ?? 0);
  const signIn = () => act('connect', async () => { window.location.assign((await crmApi.connect(config.service)).url); });
  const sync = () => act('sync', async () => { setConn((await crmApi.sync(config.service)).connection); showToast('info', 'Sync started.'); });
  const saveKeys = (body: CrmCredentialsBody) => act('keys', async () => {
    setState(await crmApi.saveCredentials(config.service, body));
    setEditingKeys(false);
    showToast('success', `${config.title} app saved. You can connect now.`);
  });
  const removeKeys = () => act('keys', async () => {
    setState(await crmApi.clearCredentials(config.service));
    showToast('success', `${config.title} app credentials removed.`);
  });
  const disconnect = () => act('disconnect', async () => {
    await crmApi.disconnect(config.service);
    setConfirm(false);
    setPicking(false);
    showToast('success', `${config.title} disconnected.`);
    await load();
  });

  const header = (
    <section className="gd-hero">
      <div className="gd-hero-copy">
        <span className="gd-eyebrow"><Lock size={12} aria-hidden /> {config.eyebrow}</span>
        <h2>{config.title}</h2>
        <p>{config.blurb}</p>
        {conn && <Pill value={conn.status} />}
      </div>
      <CrmArt running={running} />
    </section>
  );

  if (!state && !migration) {
    return (
      <div className="dbc gd sl">
        {header}
        <ErrorBanner error={error} />
        {error
          ? <div><button type="button" className="dbc-btn" onClick={() => void load()}>Try again</button></div>
          : <div className="dbc-skeleton" style={{ minHeight: 160 }} />}
      </div>
    );
  }

  const ready = !!state && state.ready && !migration;
  const configured = !!svcState?.configured;
  const signedIn = !!conn && conn.status !== 'reauthorize';
  const summary = scopeSummary(conn);
  const chosen = !!summary;
  const stage = !signedIn ? 0 : !chosen ? 1 : 2;
  const steps: Array<[string, string, string, boolean]> = [
    ['1', config.signInLabel, conn ? (conn.account_name ?? conn.instance_url ?? 'Connected') : 'Allow read-only access', signedIn],
    ['2', 'Choose objects', summary ?? 'Pick safe CRM objects', chosen],
    ['3', 'Sync', conn?.last_sync_at ? `${(conn.record_count ?? 0).toLocaleString()} records` : 'Import records', conn?.last_sync_status === 'success'],
  ];
  const canSync = chosen && !running && !!conn && conn.status !== 'reauthorize' && !busy;

  return (
    <div className="dbc gd sl">
      {header}
      <ErrorBanner error={error} />
      {cbNotice?.status === 'denied' && (
        <Notice tone="warn">
          {config.title} sign-in was cancelled or not allowed, so nothing was connected. You can try again whenever you are ready.{' '}
          <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>Dismiss</button>
        </Notice>
      )}
      {cbNotice?.status === 'error' && (
        <Notice tone="crit">
          {config.title} sign-in could not be completed. {(cbNotice.reason && REASONS[cbNotice.reason]) || 'Please try again and verify your OAuth app settings.'}{' '}
          <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>Dismiss</button>
        </Notice>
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
              <p>{config.title} needs a small database update before it can be used. Ask an administrator to run <code>php artisan migrate</code>, then reload this page.</p>
            </div>
          )}

          {ready && state && svcState && (!configured || editingKeys) && (
            <CrmKeyForm
              config={config}
              redirectUri={state.redirect_uri}
              svcState={svcState}
              replacing={configured}
              busy={busy === 'keys'}
              onSave={(body) => void saveKeys(body)}
              onCancel={editingKeys ? () => setEditingKeys(false) : undefined}
            />
          )}

          {ready && configured && !editingKeys && !conn && (
            <div className="gd-card gd-center">
              <h3>{config.signInLabel}</h3>
              <p>{config.signInBlurb}</p>
              <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void signIn()} disabled={busy === 'connect'}>
                <LogIn size={15} aria-hidden />{busy === 'connect' ? `Opening ${config.title}…` : config.signInLabel}
              </button>
            </div>
          )}

          {ready && configured && !editingKeys && conn && (
            <>
              {conn.status === 'reauthorize' && (
                <Notice tone="warn">
                  {config.title} access expired or was revoked{conn.status_message ? ` (${conn.status_message})` : ''}.{' '}
                  <button type="button" className="dbc-btn" onClick={() => void signIn()} disabled={busy === 'connect'}>Reconnect</button>
                </Notice>
              )}
              {conn.status === 'error' && <Notice tone="crit">{conn.status_message || `${config.title} reported a problem. Try syncing again.`}</Notice>}
              <div className="gd-card gd-live" data-running={running}>
                <div className="gd-stats">
                  <div className="gd-stat"><small>Instance</small><strong className="sl-sub">{conn.account_name || conn.instance_url || '—'}</strong></div>
                  <div className="gd-stat"><small>Scope</small><strong>{summary ?? 'Not chosen yet'}</strong></div>
                  <div className="gd-stat gd-big"><small>Records indexed</small><strong>{conn.record_count === null ? '—' : items.toLocaleString()}</strong></div>
                  <div className="gd-stat"><small>Last sync</small><strong>{formatDate(conn.last_sync_at)}{conn.last_sync_status && conn.last_sync_status !== 'success' ? ` (${conn.last_sync_status})` : ''}</strong></div>
                </div>
                {running && <div className="gd-progress" role="status" aria-label="Sync in progress"><i /></div>}
                {conn.last_sync_status === 'failed' && conn.last_sync_message && <Notice tone="crit">{conn.last_sync_message}</Notice>}
                {conn.last_sync_status === 'success' && conn.last_sync_message && <small className="sl-note">{conn.last_sync_message}</small>}
                <div className="dbc-actions">
                  <button type="button" className="dbc-btn" onClick={() => setPicking(true)} disabled={conn.status === 'reauthorize' || running}>
                    <SlidersHorizontal size={14} aria-hidden />{chosen ? 'Change scope' : 'Choose objects'}
                  </button>
                  <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void sync()} disabled={!canSync}>
                    <RefreshCw size={14} aria-hidden className={running ? 'gd-spin' : undefined} />{running ? 'Syncing…' : 'Sync now'}
                  </button>
                  <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirm(true)} disabled={!!busy}>
                    <Unplug size={14} aria-hidden />Disconnect
                  </button>
                </div>
                {!chosen && conn.status !== 'reauthorize' && <small className="sl-note">Choose CRM objects first. Sync stays off until you do.</small>}
              </div>
              {picking && conn.status !== 'reauthorize' && (
                <CrmScopePicker
                  config={config}
                  conn={conn}
                  busy={busy}
                  act={act}
                  onCancel={() => setPicking(false)}
                  onSaved={(c) => { setConn(c); setPicking(false); showToast('success', 'Scope saved. You can sync now.'); }}
                />
              )}
            </>
          )}
        </div>

        {ready && state && svcState && (
          <aside className="gd-aside" aria-label="About this connector">
            <div className="gd-side-card">
              <h4><Briefcase size={15} aria-hidden /> What gets imported</h4>
              <ul>
                <li>Only the safe objects you select from the fixed list</li>
                <li>Normalized minimal fields: name/title, stage/status, owner, amount, modified time, capped excerpt</li>
                <li>Incremental sync checkpoints keep re-syncs fast and idempotent</li>
              </ul>
            </div>
            <div className="gd-side-card">
              <h4><ShieldCheck size={15} aria-hidden /> Privacy &amp; safety</h4>
              <ul>
                <li>Email, phone, address, and personal contact PII are never stored</li>
                <li>Read-only OAuth scopes; nothing in {config.title} is changed</li>
                <li>Tokens are encrypted per tenant and removed on disconnect</li>
              </ul>
            </div>
            {svcState.credentials.source && (
              <div className="gd-side-card">
                <h4><KeyRound size={15} aria-hidden /> {config.title} app</h4>
                <div className="gd-appkeys">
                  <span><KeyRound size={13} aria-hidden /> App ID: <code>{svcState.credentials.client_id}</code></span>
                  {svcState.credentials.options.env && <small>Environment: <code>{svcState.credentials.options.env}</code></small>}
                  {svcState.credentials.options.dc && <small>Data centre: <code>{svcState.credentials.options.dc}</code></small>}
                  <button type="button" className="dbc-btn" onClick={() => setEditingKeys(true)}>Replace</button>
                  <button type="button" className="dbc-btn" data-variant="danger" onClick={() => void removeKeys()} disabled={busy === 'keys'}>Remove</button>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Disconnect ${config.title}?`}
          confirmLabel="Disconnect"
          busy={busy === 'disconnect'}
          body={<p>The stored OAuth tokens are revoked where supported and deleted, and nothing more is read. Records already imported stay in the Brain.</p>}
          onCancel={() => setConfirm(false)}
          onConfirm={() => void disconnect()}
        />
      )}
    </div>
  );
}
