import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Eye, EyeOff, Pencil, Plug, Plus, RefreshCw, Save, Search, Trash2 } from 'lucide-react';
import {
  enterpriseSystemsApi,
  type AllowListedSchemaItem,
  type EnterpriseAuthType,
  type EnterpriseConnection,
  type EnterpriseConnectionInput,
  type EnterpriseService,
  type EnterpriseTestResult,
  type SapEntitySetMeta,
} from '../../../api/enterpriseSystems';
import { ApiError } from '../../../api/client';
import { useToast } from '../../Toast';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './EnterpriseSystems.css';

interface ServiceSpec {
  service: EnterpriseService;
  title: string;
  subtitle: string;
  addLabel: string;
  emptyTitle: string;
  emptyBody: string;
  urlPlaceholder: string;
  urlHint: string;
  secretLabel: string;
  readOnlyNote: string;
}

const SPECS: Record<EnterpriseService, ServiceSpec> = {
  sap: {
    service: 'sap',
    title: 'SAP OData',
    subtitle: 'Read-only SAP Gateway / S/4HANA OData v2 & v4 extraction. Discovers entity sets safely from $metadata and filters out sensitive columns.',
    addLabel: 'Add SAP connection',
    emptyTitle: 'No SAP OData connections yet',
    emptyBody: 'Connect your SAP Gateway or S/4HANA OData service to discover entity sets and sync operational records incrementally.',
    urlPlaceholder: 'https://sap.example.com/sap/opu/odata/sap/API_SALES_ORDER_SRV',
    urlHint: 'HTTPS OData service root URL (without /$metadata or query strings).',
    secretLabel: 'Password or API key',
    readOnlyNote: 'Read-only GET requests only. Passwords, tokens, and secret-like columns are automatically stripped.',
  },
  odoo: {
    service: 'odoo',
    title: 'Odoo',
    subtitle: 'Read-only Odoo JSON-RPC extraction via search_read across allow-listed business models with write_date incremental sync.',
    addLabel: 'Add Odoo connection',
    emptyTitle: 'No Odoo connections yet',
    emptyBody: 'Connect your Odoo instance with a database name, login, and API key to sync CRM, sales, project, and directory records.',
    urlPlaceholder: 'https://mycompany.odoo.com',
    urlHint: 'HTTPS Odoo base URL (without /jsonrpc).',
    secretLabel: 'API key',
    readOnlyNote: 'Read-only JSON-RPC (common.authenticate & search_read). Only safe allow-listed models and non-sensitive fields are queried.',
  },
  servicenow: {
    service: 'servicenow',
    title: 'ServiceNow',
    subtitle: 'Read-only ServiceNow Table API extraction across allow-listed IT & CMDB tables with sys_updated_on incremental sync.',
    addLabel: 'Add ServiceNow connection',
    emptyTitle: 'No ServiceNow connections yet',
    emptyBody: 'Connect your *.service-now.com instance with an API user to sync incidents, changes, problems, CMDB CIs, and directory info.',
    urlPlaceholder: 'https://acme.service-now.com',
    urlHint: 'HTTPS *.service-now.com instance URL.',
    secretLabel: 'Password or token',
    readOnlyNote: 'Read-only GET /api/now/table requests against allow-listed tables and restricted sysparm_fields only.',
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

interface FormProps {
  spec: ServiceSpec;
  connection: EnterpriseConnection | null;
  onSaved: (c: EnterpriseConnection) => void;
  onCancel: () => void;
}

function ConnectionForm({ spec, connection, onSaved, onCancel }: FormProps) {
  const { service } = spec;
  const [saved, setSaved] = useState<EnterpriseConnection | null>(connection);
  const [name, setName] = useState(connection?.name ?? '');
  const [baseUrl, setBaseUrl] = useState(connection?.base_url ?? 'https://');
  const [authType, setAuthType] = useState<EnterpriseAuthType>(
    connection?.auth_type ?? (service === 'odoo' ? 'api_key' : 'basic'),
  );
  const [authHeaderName, setAuthHeaderName] = useState(connection?.auth_header_name ?? 'APIKey');
  const [username, setUsername] = useState(connection?.username ?? '');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  // Service-specific scope config
  const [database, setDatabase] = useState(connection?.config?.database ?? '');
  const [watermark, setWatermark] = useState(connection?.config?.watermark ?? '');
  const [selected, setSelected] = useState<string[]>(() => {
    if (service === 'sap') return connection?.config?.entity_sets ?? [];
    if (service === 'odoo') return connection?.config?.models ?? [];
    return connection?.config?.tables ?? [];
  });

  // Discovery & test state
  const [sapSets, setSapSets] = useState<SapEntitySetMeta[]>([]);
  const [allowItems, setAllowItems] = useState<AllowListedSchemaItem[]>([]);
  const [testResult, setTestResult] = useState<EnterpriseTestResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'discover' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const buildInput = (): EnterpriseConnectionInput => {
    const config =
      service === 'sap'
        ? { entity_sets: selected, ...(watermark.trim() ? { watermark: watermark.trim() } : {}) }
        : service === 'odoo'
          ? { database: database.trim(), models: selected }
          : { tables: selected };

    return {
      name: name.trim(),
      base_url: baseUrl.trim(),
      auth_type: authType,
      ...(authType === 'api_key_header' ? { auth_header_name: authHeaderName.trim() } : {}),
      ...(authType === 'basic' || service === 'odoo' ? { username: username.trim() } : {}),
      ...(secret ? { secret } : {}),
      config,
    };
  };

  const persist = async (): Promise<EnterpriseConnection> => {
    const res = saved
      ? await enterpriseSystemsApi.update(service, saved.id, buildInput())
      : await enterpriseSystemsApi.create(service, buildInput());
    setSaved(res.connection);
    setSecret('');
    return res.connection;
  };

  const runTest = async () => {
    setBusy('test');
    setError(null);
    setTestResult(null);
    try {
      const c = await persist();
      const res = await enterpriseSystemsApi.test(service, c.id);
      setTestResult(res);
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const runDiscover = async () => {
    setBusy('discover');
    setError(null);
    try {
      const c = await persist();
      const res = await enterpriseSystemsApi.discover(service, c.id);
      if ('entity_sets' in res) {
        setSapSets(res.entity_sets);
      } else if ('models' in res) {
        setAllowItems(res.models);
      } else if ('tables' in res) {
        setAllowItems(res.tables);
      }
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      const c = await persist();
      onSaved(c);
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const toggleItem = (item: string) => {
    setSelected((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  };

  const missingCreds =
    (!secret && !saved?.has_secret) ||
    ((authType === 'basic' || service === 'odoo') && !username.trim()) ||
    (authType === 'api_key_header' && !authHeaderName.trim());
  const missing =
    !name.trim() ||
    !/^https:\/\/.+/.test(baseUrl.trim()) ||
    (service === 'odoo' && !database.trim()) ||
    missingCreds;

  const sapDateCandidates = Array.from(
    new Set(
      sapSets
        .filter((s) => selected.length === 0 || selected.includes(s.name))
        .flatMap((s) => s.date_properties),
    ),
  );

  return (
    <form
      className="dbc-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) void save();
      }}
      autoComplete="off"
      aria-label={connection ? `Edit ${spec.title} connection` : `Add ${spec.title} connection`}
    >
      <h3>{connection ? `Edit ${connection.name}` : spec.addLabel}</h3>
      <Notice tone="info">{spec.readOnlyNote} Credentials are encrypted at rest and never returned. Private/metadata networks are blocked.</Notice>
      <ErrorBanner error={error} />

      <div className="esys-cols">
        <Field label="Connection name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder={`Production ${spec.title}`} />
        </Field>
        <Field label="Base URL" hint={spec.urlHint}>
          <input type="text" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={spec.urlPlaceholder} inputMode="url" />
        </Field>

        {service === 'sap' && (
          <Field label="Authentication">
            <select value={authType} onChange={(e) => setAuthType(e.target.value as EnterpriseAuthType)}>
              <option value="basic">Basic (username + password)</option>
              <option value="api_key_header">API key header</option>
            </select>
          </Field>
        )}

        {service === 'sap' && authType === 'api_key_header' && (
          <Field label="API key header name" hint="For example APIKey or X-API-Key.">
            <input type="text" value={authHeaderName} onChange={(e) => setAuthHeaderName(e.target.value)} />
          </Field>
        )}

        {service === 'odoo' && (
          <Field label="Database name" hint="Exact Odoo database identifier.">
            <input type="text" value={database} onChange={(e) => setDatabase(e.target.value)} placeholder="prod_db" />
          </Field>
        )}

        {(authType === 'basic' || service === 'odoo') && (
          <Field label={service === 'odoo' ? 'Login / Username' : 'Username'}>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={service === 'odoo' ? 'admin@company.com' : 'svc_readonly'} />
          </Field>
        )}

        <label className="dbc-field">
          <span>{spec.secretLabel}</span>
          <div className="esys-secret">
            <input
              type={showSecret ? 'text' : 'password'}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoComplete="new-password"
              placeholder={saved?.has_secret ? 'Stored. Type to replace.' : ''}
              aria-label={spec.secretLabel}
            />
            <button
              type="button"
              className="dbc-btn"
              onClick={() => setShowSecret((s) => !s)}
              aria-label={showSecret ? 'Hide secret' : 'Show secret'}
              aria-pressed={showSecret}
            >
              {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </label>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}>
          <Plug size={14} />
          {busy === 'test' ? 'Testing…' : 'Test connection'}
        </button>
        <button type="button" className="dbc-btn" onClick={() => void runDiscover()} disabled={busy !== null || missing}>
          <Search size={14} />
          {busy === 'discover' ? 'Discovering…' : service === 'sap' ? 'Discover entity sets' : service === 'odoo' ? 'Discover models' : 'Discover tables'}
        </button>
      </div>

      {testResult && !testResult.ok && (
        <Notice tone="crit">
          <strong>{testResult.message ?? 'Connection test failed.'}</strong>
          {testResult.status ? ` (HTTP ${testResult.status})` : ''}
        </Notice>
      )}

      {testResult?.ok && (
        <div aria-label="Test result">
          <Notice tone="good">
            Connected (HTTP {testResult.status ?? 200}).
            {testResult.entity_set_count !== undefined ? ` Discovered ${testResult.entity_set_count} entity set(s).` : ''}
            {testResult.sample.length > 0 ? ` Sampled ${testResult.sample.length} record(s).` : ''}
          </Notice>
          {testResult.sample.length > 0 && (
            <div className="esys-scroll">
              <table aria-label="Sample records">
                <thead>
                  <tr>{Object.keys(testResult.sample[0]).map((k) => <th key={k}>{k}</th>)}</tr>
                </thead>
                <tbody>
                  {testResult.sample.map((row, idx) => (
                    <tr key={idx}>
                      {Object.keys(testResult.sample[0]).map((k) => <td key={k}>{row[k]}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(sapSets.length > 0 || allowItems.length > 0 || selected.length > 0) && (
        <fieldset className="esys-scope">
          <legend>{service === 'sap' ? 'Entity sets to sync' : service === 'odoo' ? 'Allow-listed Odoo models' : 'Allow-listed ServiceNow tables'}</legend>

          {sapSets.length > 0 && (
            <div className="esys-checklist" role="group" aria-label="SAP entity sets">
              {sapSets.map((es) => (
                <label key={es.name} className="esys-item">
                  <input type="checkbox" checked={selected.includes(es.name)} onChange={() => toggleItem(es.name)} />
                  <div>
                    <strong>{es.name}</strong>
                    <small>{es.properties.length} safe fields</small>
                  </div>
                </label>
              ))}
            </div>
          )}

          {allowItems.length > 0 && (
            <div className="esys-checklist" role="group" aria-label={service === 'odoo' ? 'Odoo models' : 'ServiceNow tables'}>
              {allowItems.map((item) => (
                <label key={item.name} className="esys-item">
                  <input type="checkbox" checked={selected.includes(item.name)} onChange={() => toggleItem(item.name)} />
                  <div>
                    <strong>{item.name}</strong>
                    <small>{item.label} ({item.fields.length} fields)</small>
                  </div>
                </label>
              ))}
            </div>
          )}

          {sapSets.length === 0 && allowItems.length === 0 && selected.length > 0 && (
            <div className="esys-tags">
              {selected.map((s) => (
                <span key={s} className="esys-tag">{s}</span>
              ))}
            </div>
          )}

          {service === 'sap' && (
            <Field label="Modified-date property (optional)" hint="Enables incremental $filter delta syncs (e.g. LastChangeDateTime).">
              <input
                type="text"
                list="sap-watermark-options"
                value={watermark}
                onChange={(e) => setWatermark(e.target.value)}
                placeholder="LastChangeDateTime"
              />
              {sapDateCandidates.length > 0 && (
                <datalist id="sap-watermark-options">
                  {sapDateCandidates.map((p) => <option key={p} value={p} />)}
                </datalist>
              )}
            </Field>
          )}
        </fieldset>
      )}

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={onCancel} disabled={busy !== null}>Cancel</button>
        <button type="submit" className="dbc-btn" data-variant="primary" disabled={busy !== null || missing}>
          <Save size={14} />
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

export function EnterpriseSystemConnector({ service, icon }: { service: EnterpriseService; icon: ReactNode }) {
  const spec = SPECS[service];
  const { showToast } = useToast();
  const [conns, setConns] = useState<EnterpriseConnection[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: EnterpriseConnection | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<EnterpriseConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await enterpriseSystemsApi.list(service);
      setConns(res.connections);
      setError(null);
      setMigration(false);
    } catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') {
        setMigration(true);
      } else {
        setError(info);
      }
    }
  }, [service]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const syncIt = (c: EnterpriseConnection) =>
    act(`sync:${c.id}`, async () => {
      const res = await enterpriseSystemsApi.sync(service, c.id);
      setConns((list) => (list ?? []).map((x) => (x.id === c.id ? res.connection : x)));
      showToast('info', 'Sync started.');
      await load();
    });

  const remove = (c: EnterpriseConnection) =>
    act(`del:${c.id}`, async () => {
      await enterpriseSystemsApi.remove(service, c.id);
      setConfirm(null);
      showToast('success', `"${c.name}" deleted. Imported records are kept.`);
      await load();
    });

  const scopeCount = (c: EnterpriseConnection): number => {
    if (service === 'sap') return c.config?.entity_sets?.length ?? 0;
    if (service === 'odoo') return c.config?.models?.length ?? 0;
    return c.config?.tables?.length ?? 0;
  };

  if (migration) {
    return (
      <div className="dbc">
        <Notice tone="warn">
          <strong>One-time update needed</strong>
          <p>Enterprise system connectors need a database update. Ask an administrator to run the pending migrations.</p>
        </Notice>
      </div>
    );
  }

  if (view.kind === 'form') {
    return (
      <div className="dbc">
        <ConnectionForm
          spec={spec}
          connection={view.connection}
          onCancel={() => {
            setView({ kind: 'list' });
            void load();
          }}
          onSaved={(c) => {
            setView({ kind: 'list' });
            showToast('success', `"${c.name}" saved.`);
            void load();
          }}
        />
      </div>
    );
  }

  return (
    <div className="dbc">
      <section className="esys-head">
        <div>
          <h2>{icon} {spec.title}</h2>
          <p>{spec.subtitle}</p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} />
          {spec.addLabel}
        </button>
      </section>

      <ErrorBanner error={error} />
      {error && (
        <div>
          <button type="button" className="dbc-btn" onClick={() => void load()}>Retry</button>
        </div>
      )}

      <div aria-live="polite">
        {conns === null && !error && (
          <div className="dbc-grid" aria-label="Loading connections">
            {[0, 1].map((i) => <div key={i} className="dbc-card dbc-skeleton" />)}
          </div>
        )}
      </div>

      {conns?.length === 0 && (
        <div className="dbc-empty">
          <div className="dbc-empty-orb" aria-hidden />
          <h3>{spec.emptyTitle}</h3>
          <p>{spec.emptyBody}</p>
        </div>
      )}

      <div className="dbc-grid">
        {(conns ?? []).map((c) => {
          const running = c.last_sync_status === 'running';
          return (
            <article key={c.id} className="dbc-card" aria-label={c.name}>
              <div className="dbc-card-top">
                <div>
                  <h3>{c.name}</h3>
                  <small className="esys-url">{c.base_url}</small>
                </div>
                <Pill value={c.status} />
              </div>

              <dl className="dbc-facts">
                <div><dt>Records</dt><dd>{c.record_count.toLocaleString()}</dd></div>
                <div><dt>Last sync</dt><dd>{c.last_sync_at ? `${formatDate(c.last_sync_at)} · ${c.last_sync_status}` : 'Never'}</dd></div>
                <div><dt>Scope</dt><dd>{scopeCount(c)} selected</dd></div>
                <div><dt>Credentials</dt><dd>{c.has_secret ? 'Encrypted' : 'Missing'}</dd></div>
              </dl>

              {c.last_sync_message && <Notice tone={c.last_sync_status === 'failed' ? 'crit' : 'info'}>{c.last_sync_message}</Notice>}
              {c.status === 'error' && c.status_message && !c.last_sync_message && <Notice tone="crit">{c.status_message}</Notice>}

              <div className="dbc-actions">
                <button
                  type="button"
                  className="dbc-btn"
                  data-variant="primary"
                  onClick={() => void syncIt(c)}
                  disabled={!!busy || running || scopeCount(c) === 0}
                >
                  <RefreshCw size={14} />
                  {running ? 'Syncing…' : 'Sync now'}
                </button>
                <button type="button" className="dbc-btn" onClick={() => setView({ kind: 'form', connection: c })} disabled={!!busy}>
                  <Pencil size={14} />
                  Edit
                </button>
                <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirm(c)} disabled={!!busy}>
                  <Trash2 size={14} />
                  Delete
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Delete "${confirm.name}"?`}
          body="The connection and its encrypted credential are deleted. Records already imported stay in the Brain."
          confirmLabel="Delete"
          busy={busy === `del:${confirm.id}`}
          onConfirm={() => void remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
