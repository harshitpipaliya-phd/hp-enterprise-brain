import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Lock, LogIn, Plug, RefreshCw, Save, ShieldCheck, Sparkles, Unplug, Users } from 'lucide-react';
import { ApiError } from '../../../api/client';
import {
  hrIdentityApi,
  type HrIdentityConnection,
  type HrIdentityService,
  type HrIdentityState,
  type HrSaveInput,
  type HrTestResult,
} from '../../../api/hrIdentity';
import { useToast } from '../../Toast';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './HrIdentity.css';

export type HrCallback = { status: 'connected' | 'denied' | 'error'; reason?: string } | null;

const POLL_MS = 3000;

const WORKDAY_FIELDS = ['worker_id', 'name', 'department', 'job_title', 'location', 'status', 'hire_date'] as const;
const DARWINBOX_FIELDS = ['employee_id', 'name', 'department', 'designation', 'location', 'status', 'date_of_joining'] as const;

const FIELD_LABELS: Record<string, string> = {
  worker_id: 'Worker ID (required)',
  employee_id: 'Employee ID (required)',
  name: 'Display name',
  department: 'Department',
  job_title: 'Job title',
  designation: 'Designation',
  location: 'Work location',
  status: 'Status',
  hire_date: 'Hire date',
  date_of_joining: 'Date of joining',
};

const CALLBACK_REASONS: Record<string, string> = {
  bad_state: 'The Microsoft Entra sign-in link expired. Please start again.',
  credentials_rejected: 'Microsoft rejected the Entra application Client ID or secret.',
  authorization_failed: 'Microsoft Entra sign-in could not be completed. Verify admin consent.',
  no_refresh_token: 'Microsoft did not issue a refresh token. Ensure offline_access is granted.',
};

interface ServiceSpec {
  service: HrIdentityService;
  title: string;
  eyebrow: string;
  description: string;
  fieldsSummary: string;
}

const SPECS: Record<HrIdentityService, ServiceSpec> = {
  workday: {
    service: 'workday',
    title: 'Workday',
    eyebrow: 'Read-only · Custom RaaS report',
    description: 'Sync workforce structure from a Workday REST/RaaS custom report using strictly mapped directory fields.',
    fieldsSummary: 'worker_id, name, department, job_title, location, status, hire_date',
  },
  darwinbox: {
    service: 'darwinbox',
    title: 'Darwinbox',
    eyebrow: 'Read-only · Employee Master API',
    description: 'Read minimal organizational directory records from Darwinbox via the dedicated read-only /masterapi/employee endpoint.',
    fieldsSummary: 'employee_id, name, department, designation, location, status, date_of_joining',
  },
  okta: {
    service: 'okta',
    title: 'Okta',
    eyebrow: 'Read-only · SSWS Directory API',
    description: 'Import Okta directory users and group memberships without reading emails, phones, logins, or recovery credentials.',
    fieldsSummary: 'users (id, status, displayName, department, title, lastLogin) & groups (id, name, member_count)',
  },
  entra: {
    service: 'entra',
    title: 'Microsoft Entra ID',
    eyebrow: 'Read-only · Delegated OAuth 2.0',
    description: 'Connect Microsoft Entra ID directories via Graph using strict $select queries and delegated read-only permissions.',
    fieldsSummary: 'users (id, displayName, department, jobTitle, accountEnabled) & groups (id, displayName)',
  },
};

function errorInfo(e: unknown): ErrorInfo {
  const errors = (e instanceof ApiError ? (e.responseJson as { errors?: Record<string, string[]> } | null)?.errors : null) ?? null;
  if (errors && typeof errors === 'object') {
    const msg = Object.entries(errors)
      .map(([f, m]) => `${f.replace(/_/g, ' ')}: ${[].concat(m as never).join(' ')}`)
      .join(' · ');
    if (msg) return { message: msg, hint: null, code: 'validation' };
  }
  return baseErrorInfo(e);
}

function SecretInput({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
}) {
  const [show, setShow] = useState(false);
  return (
    <label className="dbc-field">
      <span>{label}</span>
      <div className="hri-secret">
        <input
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          spellCheck={false}
          aria-label={label}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="dbc-btn"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={show}
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
    </label>
  );
}

function HeroArt({ running, icon }: { running: boolean; icon: ReactNode }) {
  return (
    <div className="gd-art" data-running={running} aria-hidden>
      <span className="gd-orb o1" />
      <span className="gd-orb o2" />
      <span className="gd-orb o3" />
      <div className="gd-stack">
        <span className="gd-doc d1" />
        <span className="gd-doc d2" />
        <span className="gd-doc d3" />
        <span className="gd-folder">{icon}</span>
      </div>
      <span className="gd-beam" />
      <span className="gd-shield"><ShieldCheck size={22} /></span>
      <span className="gd-beam b2" />
      <span className="gd-brain"><Sparkles size={24} /></span>
    </div>
  );
}

export function HrIdentityConnector({
  service,
  icon,
  callback = null,
}: {
  service: HrIdentityService;
  icon: ReactNode;
  callback?: HrCallback;
}) {
  const spec = SPECS[service];
  const { showToast } = useToast();
  const [state, setState] = useState<HrIdentityState | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [cbNotice, setCbNotice] = useState<HrCallback>(
    callback && callback.status !== 'connected' ? callback : null,
  );
  const [testResult, setTestResult] = useState<HrTestResult | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const wasRunning = useRef(false);

  // Form states
  const [baseUrl, setBaseUrl] = useState('');
  const [authType, setAuthType] = useState<'basic' | 'bearer'>('basic');
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [datasetKey, setDatasetKey] = useState('');
  const [fieldMap, setFieldMap] = useState<Record<string, string>>({});
  const [syncUsers, setSyncUsers] = useState(true);
  const [syncGroups, setSyncGroups] = useState(true);

  // Entra app credentials form
  const [entraClientId, setEntraClientId] = useState('');
  const [entraClientSecret, setEntraClientSecret] = useState('');
  const [entraDirectory, setEntraDirectory] = useState('organizations');

  const hydrateForm = useCallback((s: HrIdentityState) => {
    const conn = s.services[service];
    if (conn) {
      setBaseUrl(conn.base_url ?? '');
      if (service === 'workday' && (conn.auth_type === 'basic' || conn.auth_type === 'bearer')) {
        setAuthType(conn.auth_type);
      }
      setUsername(conn.username_or_key ?? '');
      setFieldMap(conn.field_map ?? {});
      if (conn.scope) {
        setSyncUsers(conn.scope.sync_users !== false);
        setSyncGroups(conn.scope.sync_groups !== false);
      }
    }
    if (service === 'entra') {
      setEntraDirectory(conn?.base_url ?? s.entra.credentials.directory ?? 'organizations');
      if (s.entra.credentials.source === 'entra' && s.entra.credentials.client_id) {
        setEntraClientId(s.entra.credentials.client_id);
      }
    }
  }, [service]);

  const load = useCallback(async () => {
    try {
      const s = await hrIdentityApi.state();
      setState(s);
      setError(null);
      if (s.ready) setMigration(false);
      hydrateForm(s);
    } catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else setError(info);
    }
  }, [hydrateForm]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (service === 'entra' && callback?.status === 'connected') {
      showToast('success', 'Microsoft Entra ID connected. You can now test or sync your directory.');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const conn: HrIdentityConnection | null = state?.services[service] ?? null;
  const running = conn?.status === 'syncing' || conn?.last_sync_status === 'running';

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
          ? `${spec.title} synced (${conn.record_count.toLocaleString()} records).`
          : (conn.last_sync_message ?? conn.status_message ?? `${spec.title} sync failed.`),
      );
    }
  }, [running, conn, load, showToast, spec.title]);

  const act = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else setError(info);
    } finally {
      setBusy(null);
    }
  }, []);

  const buildSavePayload = (): HrSaveInput => {
    if (service === 'workday') {
      return {
        base_url: baseUrl.trim(),
        auth_type: authType,
        ...(authType === 'basic' ? { username_or_key: username.trim() } : {}),
        ...(secret ? { secret } : {}),
        ...(Object.keys(fieldMap).length > 0 ? { field_map: fieldMap } : {}),
      };
    }
    if (service === 'darwinbox') {
      return {
        base_url: baseUrl.trim(),
        ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
        ...(datasetKey.trim() ? { dataset_key: datasetKey.trim() } : {}),
        ...(Object.keys(fieldMap).length > 0 ? { field_map: fieldMap } : {}),
      };
    }
    if (service === 'okta') {
      return {
        base_url: baseUrl.trim(),
        ...(secret.trim() ? { secret: secret.trim() } : {}),
        scope: { sync_users: syncUsers, sync_groups: syncGroups },
      };
    }
    return {
      ...(entraClientId.trim() ? { client_id: entraClientId.trim() } : {}),
      ...(entraClientSecret.trim() ? { client_secret: entraClientSecret.trim() } : {}),
      directory: entraDirectory.trim() || 'organizations',
      scope: { sync_users: syncUsers, sync_groups: syncGroups },
    };
  };

  const saveConfig = () => act('save', async () => {
    const res = await hrIdentityApi.save(service, buildSavePayload());
    setState(res.state);
    setSecret('');
    setApiKey('');
    setDatasetKey('');
    setEntraClientSecret('');
    showToast('success', `${spec.title} configuration saved.`);
  });

  const runTest = () => act('test', async () => {
    const r = await hrIdentityApi.test(service);
    setTestResult(r);
    await load();
    if (r.ok) showToast('success', `${spec.title} connection verified.`);
  });

  const connectEntra = () => act('connect', async () => {
    const { url } = await hrIdentityApi.connectEntra();
    window.location.assign(url);
  });

  const runSync = () => act('sync', async () => {
    const res = await hrIdentityApi.sync(service);
    setState((prev) => (prev ? { ...prev, services: { ...prev.services, [service]: res.connection } } : prev));
    showToast('info', `${spec.title} sync started.`);
  });

  const disconnect = () => act('disconnect', async () => {
    await hrIdentityApi.remove(service);
    setConfirmDisconnect(false);
    setTestResult(null);
    setBaseUrl('');
    setUsername('');
    setSecret('');
    setApiKey('');
    setDatasetKey('');
    setFieldMap({});
    showToast('success', `${spec.title} disconnected. Imported records remain.`);
    await load();
  });

  const copyRedirectUri = async () => {
    if (!state?.entra.redirect_uri) return;
    try {
      await navigator.clipboard.writeText(state.entra.redirect_uri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1500);
    } catch {
      /* selectable fallback */
    }
  };

  const header = (
    <section className="gd-hero">
      <div className="gd-hero-copy">
        <span className="gd-eyebrow"><Lock size={12} aria-hidden /> {spec.eyebrow}</span>
        <h2>{spec.title}</h2>
        <p>{spec.description}</p>
        {conn && <Pill value={conn.status} />}
      </div>
      <HeroArt running={running} icon={icon} />
    </section>
  );

  if (!state && !migration) {
    return (
      <div className="dbc gd hri">
        {header}
        <ErrorBanner error={error} />
        {error ? (
          <div><button type="button" className="dbc-btn" onClick={() => void load()}>Retry</button></div>
        ) : (
          <div className="dbc-skeleton" style={{ minHeight: 160 }} />
        )}
      </div>
    );
  }

  if (migration || (state && !state.ready)) {
    return (
      <div className="dbc gd hri">
        {header}
        <Notice tone="warn">
          <strong>One-time update needed</strong>
          <p>HR &amp; Identity connectors need a database update. Ask an administrator to run <code>php artisan migrate</code>.</p>
        </Notice>
      </div>
    );
  }

  const allowedMapFields = service === 'workday' ? WORKDAY_FIELDS : service === 'darwinbox' ? DARWINBOX_FIELDS : [];
  const discoveredCols = testResult?.columns ?? [];
  const canSync = !!conn && conn.status !== 'reauthorize' && !running && busy === null
    && (service === 'workday' ? !!conn.field_map?.worker_id : service === 'darwinbox' ? !!conn.field_map?.employee_id : true);

  return (
    <div className="dbc gd hri">
      {header}
      <ErrorBanner error={error} />

      {cbNotice?.status === 'denied' && (
        <Notice tone="warn">
          Microsoft Entra ID sign-in was cancelled.
          <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>Dismiss</button>
        </Notice>
      )}
      {cbNotice?.status === 'error' && (
        <Notice tone="crit">
          {(cbNotice.reason && CALLBACK_REASONS[cbNotice.reason]) || 'Microsoft Entra ID sign-in failed.'}
          <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>Dismiss</button>
        </Notice>
      )}

      <div className="hri-privacy" role="note" aria-label="Privacy guarantee">
        <Lock size={16} aria-hidden />
        <div>
          <strong>Privacy-first: strictly minimal directory fields only.</strong>{' '}
          Allowed fields: <code>{spec.fieldsSummary}</code>. Emails, phone numbers, compensation, SSN/national IDs, passwords, and private profile PII are never read or stored.
        </div>
      </div>

      {conn && (
        <section className="gd-card" aria-label="Connection status">
          <div className="hri-status-live" aria-live="polite">
            <div>
              <strong>{conn.account_name ?? spec.title}</strong>
              {conn.status_message && <p className="dbc-muted">{conn.status_message}</p>}
            </div>
            <div className="dbc-actions">
              <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || running}>
                <Plug size={14} />{busy === 'test' ? 'Testing…' : 'Test connection'}
              </button>
              <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => void runSync()} disabled={!canSync}>
                <RefreshCw size={14} className={running ? 'gd-spin' : ''} />{running ? 'Syncing…' : 'Sync now'}
              </button>
              <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirmDisconnect(true)} disabled={busy !== null}>
                <Unplug size={14} />Disconnect
              </button>
            </div>
          </div>
          <dl className="dbc-facts">
            <div><dt>Status</dt><dd><Pill value={conn.status} /></dd></div>
            <div><dt>Indexed records</dt><dd>{conn.record_count.toLocaleString()}</dd></div>
            <div><dt>Last sync</dt><dd>{formatDate(conn.last_sync_at)}</dd></div>
            <div><dt>Last result</dt><dd>{conn.last_sync_message ?? '—'}</dd></div>
          </dl>
        </section>
      )}

      <form
        className="gd-card"
        autoComplete="off"
        aria-label={`${spec.title} configuration`}
        onSubmit={(e) => { e.preventDefault(); void saveConfig(); }}
      >
        <h3>{conn ? `${spec.title} settings` : `Connect ${spec.title}`}</h3>

        {service === 'workday' && (
          <div className="hri-cols">
            <Field label="Workday RaaS / REST report URL" hint="HTTPS only, host must match *.workday.com or *.myworkday.com.">
              <input
                type="text"
                inputMode="url"
                placeholder="https://wd2-impl.workday.com/ccx/service/customreport2/tenant/isu/Workers?format=json"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </Field>
            <Field label="Authentication">
              <select value={authType} onChange={(e) => setAuthType(e.target.value as 'basic' | 'bearer')}>
                <option value="basic">Basic (ISU username &amp; password)</option>
                <option value="bearer">Bearer token</option>
              </select>
            </Field>
            {authType === 'basic' && (
              <Field label="ISU Username">
                <input type="text" placeholder="isu_directory_reader" value={username} onChange={(e) => setUsername(e.target.value)} />
              </Field>
            )}
            <SecretInput
              label={authType === 'basic' ? 'ISU Password' : 'Bearer Token'}
              value={secret}
              placeholder={conn?.has_secret ? 'Stored encrypted. Type to replace.' : 'Enter credential'}
              onChange={setSecret}
            />
          </div>
        )}

        {service === 'darwinbox' && (
          <>
            <Notice tone="info">
              Read-only integration: requests are sent strictly via <code>POST /masterapi/employee</code> on your Darwinbox domain.
            </Notice>
            <div className="hri-cols">
              <Field label="Darwinbox Host URL" hint="HTTPS only, must match *.darwinbox.in or *.darwinbox.com.">
                <input
                  type="text"
                  inputMode="url"
                  placeholder="https://acme.darwinbox.in"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                />
              </Field>
              <SecretInput
                label="API Key"
                value={apiKey}
                placeholder={conn?.has_secret ? 'Stored encrypted. Type to replace.' : 'Paste API key'}
                onChange={setApiKey}
              />
              <SecretInput
                label="Dataset / Secret Key"
                value={datasetKey}
                placeholder={conn?.has_secret ? 'Stored encrypted. Type to replace.' : 'Paste dataset key'}
                onChange={setDatasetKey}
              />
            </div>
          </>
        )}

        {service === 'okta' && (
          <>
            <div className="hri-cols">
              <Field label="Okta Organization URL" hint="Must match https://<org>.okta.com, .oktapreview.com, or .okta-emea.com.">
                <input
                  type="text"
                  inputMode="url"
                  placeholder="https://acme.okta.com"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                />
              </Field>
              <SecretInput
                label="Read-only SSWS API Token"
                value={secret}
                placeholder={conn?.has_secret ? 'Stored encrypted. Type to replace.' : 'Paste SSWS token'}
                onChange={setSecret}
              />
            </div>
            <div className="hri-checks" role="group" aria-label="Okta directory scope">
              <label>
                <input type="checkbox" checked={syncUsers} onChange={(e) => setSyncUsers(e.target.checked)} />
                <span>Sync Users (id, status, displayName, department, title, lastLogin)</span>
              </label>
              <label>
                <input type="checkbox" checked={syncGroups} onChange={(e) => setSyncGroups(e.target.checked)} />
                <span>Sync Groups (id, name, member count)</span>
              </label>
            </div>
          </>
        )}

        {service === 'entra' && state && (
          <>
            {state.entra.credentials.source === 'microsoft_settings' && (
              <Notice tone="good">
                Reusing your tenant&apos;s Microsoft 365 app registration (Client ID: <code>{state.entra.credentials.client_id}</code>). You can connect immediately, or enter separate Entra credentials below.
              </Notice>
            )}
            <Notice tone="info">
              Required delegated scopes: <code>{state.entra.scopes}</code>. An Entra ID administrator must grant <strong>Admin Consent</strong> for directory-wide reads.
            </Notice>
            <div className="gd-uri">
              <span>Redirect URI:</span>
              <code>{state.entra.redirect_uri}</code>
              <button type="button" className="dbc-btn" onClick={() => void copyRedirectUri()}>
                {copiedUri ? <Check size={13} /> : <Copy size={13} />}
                {copiedUri ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="hri-cols">
              <Field label="Entra Client ID (optional if reusing Microsoft 365 settings)">
                <input
                  type="text"
                  placeholder="00000000-0000-0000-0000-000000000000"
                  value={entraClientId}
                  onChange={(e) => setEntraClientId(e.target.value)}
                />
              </Field>
              <SecretInput
                label="Entra Client Secret"
                value={entraClientSecret}
                placeholder={state.entra.credentials.source === 'entra' ? 'Stored encrypted. Type to replace.' : 'Paste client secret'}
                onChange={setEntraClientSecret}
              />
              <Field label="Tenant / Directory" hint="organizations, tenant GUID, or verified domain.">
                <input
                  type="text"
                  placeholder="organizations"
                  value={entraDirectory}
                  onChange={(e) => setEntraDirectory(e.target.value)}
                />
              </Field>
            </div>
            <div className="hri-checks" role="group" aria-label="Entra directory scope">
              <label>
                <input type="checkbox" checked={syncUsers} onChange={(e) => setSyncUsers(e.target.checked)} />
                <span>Sync Users (id, displayName, department, jobTitle, accountEnabled)</span>
              </label>
              <label>
                <input type="checkbox" checked={syncGroups} onChange={(e) => setSyncGroups(e.target.checked)} />
                <span>Sync Groups (id, displayName)</span>
              </label>
            </div>
          </>
        )}

        {(service === 'workday' || service === 'darwinbox') && (
          <fieldset className="hri-map">
            <legend>Allowed Directory Field Mapping</legend>
            <p className="dbc-muted">Map your report columns to the 7 permitted workforce fields. Unmapped and PII columns are dropped.</p>
            <div className="hri-map-grid">
              {allowedMapFields.map((target) => (
                <Field key={target} label={FIELD_LABELS[target] ?? target}>
                  {discoveredCols.length > 0 ? (
                    <select
                      aria-label={`Map ${target}`}
                      value={fieldMap[target] ?? ''}
                      onChange={(e) => setFieldMap((m) => ({ ...m, [target]: e.target.value }))}
                    >
                      <option value="">— Not mapped —</option>
                      {discoveredCols.map((col) => (
                        <option key={col} value={col}>{col}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      aria-label={`Map ${target}`}
                      placeholder={`Source column for ${target}`}
                      value={fieldMap[target] ?? ''}
                      onChange={(e) => setFieldMap((m) => ({ ...m, [target]: e.target.value }))}
                    />
                  )}
                </Field>
              ))}
            </div>
          </fieldset>
        )}

        <div className="dbc-actions">
          <button type="submit" className="dbc-btn" data-variant="primary" disabled={busy !== null}>
            <Save size={14} />{busy === 'save' ? 'Saving…' : 'Save settings'}
          </button>
          {service === 'entra' && (
            <button
              type="button"
              className="dbc-btn dbc-btn-glow"
              onClick={() => void connectEntra()}
              disabled={busy !== null || !state?.entra.configured}
            >
              <LogIn size={14} />{conn?.status === 'connected' ? 'Reconnect Microsoft Entra ID' : 'Connect Microsoft Entra ID'}
            </button>
          )}
          {!conn && service !== 'entra' && (
            <span className="dbc-muted">Save settings first, then click Test connection to preview safe columns.</span>
          )}
          {service === 'entra' && !state?.entra.configured && (
            <span className="dbc-muted"><KeyRound size={12} aria-hidden /> Save Entra Client ID &amp; secret above (or configure Microsoft 365 settings) first.</span>
          )}
        </div>
      </form>

      {testResult && !testResult.ok && (
        <Notice tone="crit">
          <strong>{testResult.message ?? 'Connection test failed.'}</strong>
        </Notice>
      )}

      {testResult?.ok && (
        <section className="gd-card" aria-label="Test preview">
          <Notice tone="good">
            Connected (HTTP {testResult.status ?? 200}).{' '}
            {testResult.columns
              ? `${testResult.columns.length} safe column(s) detected, ${testResult.record_count_in_sample ?? 0} record(s) in report.`
              : `${testResult.user_count_in_sample ?? 0} user(s) and ${testResult.group_count_in_sample ?? 0} group(s) sampled.`}
          </Notice>
          {testResult.sample.length > 0 && (
            <div className="hri-sample">
              <table className="rest-table" aria-label="Preview sample">
                <thead>
                  <tr>{Object.keys(testResult.sample[0]).map((c) => <th key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {testResult.sample.map((row, idx) => (
                    <tr key={idx}>
                      {Object.keys(testResult.sample[0]).map((c) => <td key={c}>{row[c]}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {confirmDisconnect && (
        <ConfirmDialog
          title={`Disconnect ${spec.title}?`}
          body={<p>Stored encrypted credentials and sync cursors for {spec.title} will be deleted. Previously imported directory records stay in the Brain.</p>}
          confirmLabel="Disconnect"
          busy={busy === 'disconnect'}
          onConfirm={() => void disconnect()}
          onCancel={() => setConfirmDisconnect(false)}
        />
      )}
    </div>
  );
}

export { Users };
