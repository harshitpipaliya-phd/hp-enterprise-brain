import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Database, Eye, EyeOff, Layers, Pencil, Plug, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { ApiError } from '../../../api/client';
import { clgApi, type ClgConnection, type ClgConnectionInput, type ClgTestResult } from '../../../api/catalogLineageGithub';
import { useToast } from '../../Toast';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import './DatabaseConnector.css';
import './ClgConnector.css';

type CatalogProvider = 'atlan' | 'openmetadata';

const PROVIDER_META: Record<CatalogProvider, { title: string; subtitle: string; chips: string[]; placeholderUrl: string; secretLabel: string }> = {
  atlan: {
    title: 'Atlan',
    subtitle: 'Search catalog tables, column counts, owners, certification status, and tags via your Atlan tenant.',
    chips: ['https://<tenant>.atlan.com', 'API Token', 'Metadata only'],
    placeholderUrl: 'https://acme.atlan.com',
    secretLabel: 'API token',
  },
  openmetadata: {
    title: 'OpenMetadata',
    subtitle: 'Sync tables, dashboards, and pipelines with owners, tags, and descriptions via bot JWT.',
    chips: ['HTTPS + IP pinning', 'Bot JWT', 'Cursor paging'],
    placeholderUrl: 'https://openmetadata.example.com',
    secretLabel: 'Bot JWT',
  },
};

const OM_ENTITIES = ['tables', 'dashboards', 'pipelines'] as const;

function errorInfo(e: unknown): ErrorInfo {
  const errors = (e instanceof ApiError ? (e.responseJson as { errors?: Record<string, string[]> } | null)?.errors : null) ?? null;
  if (errors && typeof errors === 'object') {
    const msg = Object.entries(errors)
      .map(([f, m]) => `${f.replace(/_/g, ' ')}: ${([] as string[]).concat(m).join(' ')}`)
      .join(' · ');
    if (msg) return { message: msg, hint: null, code: 'validation' };
  }
  return baseErrorInfo(e);
}

interface FormProps {
  connection: ClgConnection | null;
  initialProvider: CatalogProvider;
  onSaved: (c: ClgConnection) => void;
  onCancel: () => void;
}

function CatalogForm({ connection, initialProvider, onSaved, onCancel }: FormProps) {
  const [saved, setSaved] = useState<ClgConnection | null>(connection);
  const [provider, setProvider] = useState<CatalogProvider>(
    (connection?.service as CatalogProvider | undefined) ?? initialProvider,
  );
  const [name, setName] = useState(connection?.name ?? '');
  const [baseUrl, setBaseUrl] = useState(connection?.base_url ?? 'https://');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [omEntities, setOmEntities] = useState<string[]>(
    () => (Array.isArray(connection?.config?.entity_types) ? (connection.config.entity_types as string[]) : [...OM_ENTITIES]),
  );
  const [test, setTest] = useState<ClgTestResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const meta = PROVIDER_META[provider];

  const payload = (): ClgConnectionInput => ({
    ...(saved ? {} : { service: provider }),
    name: name.trim(),
    base_url: baseUrl.trim(),
    ...(secret ? { secret } : {}),
    config: provider === 'openmetadata' ? { entity_types: omEntities } : { asset_types: ['Table', 'View', 'MaterialisedView'] },
  });

  const persist = async (): Promise<ClgConnection> => {
    const res = saved ? await clgApi.update(saved.id, payload()) : await clgApi.create(payload());
    setSaved(res.connection);
    setSecret('');
    return res.connection;
  };

  const runTest = async () => {
    setBusy('test');
    setError(null);
    setTest(null);
    try {
      const c = await persist();
      const res = await clgApi.test(c.id);
      setTest(res);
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

  const toggleEntity = (ent: string) =>
    setOmEntities((prev) => (prev.includes(ent) ? prev.filter((x) => x !== ent) : [...prev, ent]));

  const missing =
    !name.trim() ||
    !/^https:\/\/.+/.test(baseUrl.trim()) ||
    (!secret && !saved?.has_secret) ||
    (provider === 'openmetadata' && omEntities.length === 0);

  return (
    <form
      className="dbc-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit catalog connection' : 'Add catalog connection'}
    >
      <h3>{connection ? `Edit ${connection.name}` : 'Add Data Catalog connection'}</h3>

      {!saved && (
        <div className="dbc-source" role="radiogroup" aria-label="Catalog provider">
          {(['atlan', 'openmetadata'] as const).map((p, idx) => (
            <button
              key={p}
              type="button"
              className="dbc-source-card"
              data-active={provider === p}
              style={{ '--i': idx } as React.CSSProperties}
              onClick={() => setProvider(p)}
              aria-pressed={provider === p}
            >
              <span className="dbc-source-glow" aria-hidden />
              <span className="dbc-source-icon" aria-hidden>
                {p === 'atlan' ? <Layers size={24} /> : <Database size={24} />}
              </span>
              <span className="dbc-source-body">
                <strong>{PROVIDER_META[p].title}</strong>
                <small>{PROVIDER_META[p].subtitle}</small>
                <span className="dbc-source-chips">
                  {PROVIDER_META[p].chips.map((c) => (
                    <em key={c}>{c}</em>
                  ))}
                </span>
              </span>
              <span className="dbc-source-check" aria-hidden />
            </button>
          ))}
        </div>
      )}

      <Notice tone="info">
        Metadata only: only catalog descriptions, owners, tags, certificate status, and column counts are indexed. Table rows are never read.
      </Notice>
      <ErrorBanner error={error} />

      <div className="clg-cols">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder={`${meta.title} Production`} />
        </Field>
        <Field
          label={provider === 'atlan' ? 'Atlan Tenant URL' : 'OpenMetadata URL'}
          hint={provider === 'atlan' ? 'Must match https://<tenant>.atlan.com.' : 'HTTPS only; private and metadata IPs are blocked.'}
        >
          <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={meta.placeholderUrl} inputMode="url" />
        </Field>
        <label className="dbc-field">
          <span>{meta.secretLabel}</span>
          <div className="clg-secret">
            <input
              type={showSecret ? 'text' : 'password'}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoComplete="new-password"
              placeholder={saved?.has_secret ? 'Stored. Type to replace.' : ''}
              aria-label={meta.secretLabel}
            />
            <button
              type="button"
              className="dbc-btn"
              onClick={() => setShowSecret((s) => !s)}
              aria-label={showSecret ? 'Hide secret' : 'Show secret'}
            >
              {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
          <small>Encrypted with the server key and never shown again.</small>
        </label>
      </div>

      {provider === 'openmetadata' && (
        <fieldset className="dbc-card" style={{ padding: 'var(--space-3)' }}>
          <legend>Entity types</legend>
          <div className="clg-checks">
            {OM_ENTITIES.map((ent) => (
              <label key={ent} className="dbc-check">
                <input type="checkbox" checked={omEntities.includes(ent)} onChange={() => toggleEntity(ent)} />
                <span>{ent}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}>
          <Plug size={14} />
          {busy === 'test' ? 'Testing…' : 'Test connection'}
        </button>
      </div>

      {test && !test.ok && (
        <Notice tone="crit">
          <strong>{test.message ?? 'The test failed.'}</strong>
          {test.status ? ` (HTTP ${test.status})` : ''}
        </Notice>
      )}
      {test?.ok && (
        <div className="dbc-card" aria-label="Test result">
          <Notice tone="good">
            Connected to {meta.title}. {test.total_found ?? test.sample.length} metadata asset(s) reachable.
          </Notice>
          {test.sample.length > 0 && (
            <div className="clg-scroll">
              <table className="clg-table" aria-label="Sample catalog assets">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Qualified Name</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {test.sample.map((row, idx) => (
                    <tr key={idx}>
                      <td>{row.name}</td>
                      <td><code>{row.qualified_name}</code></td>
                      <td>{row.state}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={onCancel} disabled={busy !== null}>
          Cancel
        </button>
        <button type="submit" className="dbc-btn" data-variant="primary" disabled={busy !== null || missing}>
          <Save size={14} />
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

/** Data Catalog connector screen (Atlan & OpenMetadata). */
export default function DataCatalogConnector() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<ClgConnection[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: ClgConnection | null; provider: CatalogProvider }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<ClgConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setConns((await clgApi.list({ group: 'catalog' })).connections);
      setError(null);
      setMigration(false);
    } catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else setError(info);
    }
  }, []);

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

  const syncIt = (c: ClgConnection) =>
    act(`sync:${c.id}`, async () => {
      await clgApi.sync(c.id);
      showToast('info', `Sync started for ${c.name}.`);
      await load();
    });

  const remove = (c: ClgConnection) =>
    act(`del:${c.id}`, async () => {
      await clgApi.remove(c.id);
      setConfirm(null);
      showToast('success', `"${c.name}" deleted.`);
      await load();
    });

  if (migration) {
    return (
      <div className="dbc">
        <Notice tone="warn">
          <strong>One-time update needed</strong>
          <p>Catalog connectors need a database update. Ask an administrator to run the pending migrations.</p>
        </Notice>
      </div>
    );
  }

  if (view.kind === 'form') {
    return (
      <div className="dbc">
        <CatalogForm
          connection={view.connection}
          initialProvider={view.provider}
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
      <section className="clg-head">
        <div>
          <h2>
            <BookOpen size={18} aria-hidden /> Atlan / OpenMetadata
          </h2>
          <p>Connect your data catalog to index table metadata, column counts, ownership, tags, and certification status—read-only, never table rows.</p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null, provider: 'atlan' })}>
          <Plus size={14} />
          Add catalog connection
        </button>
      </section>

      <ErrorBanner error={error} />
      {error && (
        <div>
          <button type="button" className="dbc-btn" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      <div aria-live="polite">
        {conns === null && !error && (
          <div className="dbc-grid" aria-label="Loading catalog connections">
            {[0, 1].map((i) => (
              <div key={i} className="dbc-card dbc-skeleton" />
            ))}
          </div>
        )}
      </div>

      {conns?.length === 0 && (
        <div className="dbc-empty">
          <div className="dbc-empty-orb" aria-hidden />
          <h3>No data catalog connections yet</h3>
          <p>Add Atlan or OpenMetadata to bring asset descriptions, owners, tags, and governance metadata into the Brain.</p>
        </div>
      )}

      <div className="dbc-grid">
        {(conns ?? []).map((c) => {
          const running = c.last_sync_status === 'running';
          const label = PROVIDER_META[(c.service as CatalogProvider) ?? 'atlan']?.title ?? c.service;
          return (
            <article key={c.id} className="dbc-card dbc-conn" aria-label={c.name}>
              <div className="dbc-card-top">
                <div>
                  <h3>{c.name}</h3>
                  <small className="clg-url">
                    {label} · {c.base_url}
                  </small>
                </div>
                <Pill value={c.status} />
              </div>
              <dl className="dbc-facts">
                <div>
                  <dt>Assets indexed</dt>
                  <dd>{c.record_count.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Last sync</dt>
                  <dd>{c.last_sync_at ? `${formatDate(c.last_sync_at)} · ${c.last_sync_status}` : 'Never'}</dd>
                </div>
              </dl>
              {c.last_sync_message && <Notice tone={c.last_sync_status === 'failed' ? 'crit' : 'info'}>{c.last_sync_message}</Notice>}
              {c.status === 'error' && c.status_message && !c.last_sync_message && <Notice tone="crit">{c.status_message}</Notice>}
              <div className="dbc-actions">
                <button type="button" className="dbc-btn" data-variant="primary" onClick={() => void syncIt(c)} disabled={!!busy || running}>
                  <RefreshCw size={14} />
                  {running ? 'Syncing…' : 'Sync now'}
                </button>
                <button
                  type="button"
                  className="dbc-btn"
                  onClick={() => setView({ kind: 'form', connection: c, provider: (c.service as CatalogProvider) ?? 'atlan' })}
                  disabled={!!busy}
                >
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
          body="The connection and its encrypted token will be removed. Already-indexed metadata stays in the Brain."
          confirmLabel="Delete"
          busy={busy === `del:${confirm.id}`}
          onConfirm={() => void remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
