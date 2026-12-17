import { useCallback, useEffect, useState } from 'react';
import { Database, Plug, Plus, Save, Search } from 'lucide-react';
import { analyticsConnectorsApi } from '../../../api/analyticsConnectors';
import type {
  AnalyticsColumnMap,
  AnalyticsConnection,
  AnalyticsDiscoverColumn,
  AnalyticsDiscoverTable,
  AnalyticsTestResult,
} from '../../../api/analyticsConnectors';
import { useToast } from '../../Toast';
import {
  AnalyticsConnectionCard,
  analyticsErrorInfo,
  DeleteConfirm,
  MigrationNotice,
  SecretInput,
  SecurityFootNote,
  WarehouseColumnMapper,
} from './AnalyticsWarehouseShared';
import { ErrorBanner, Field, Notice } from './parts';
import type { ErrorInfo } from './helpers';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './AnalyticsConnectors.css';

function SnowflakeForm({
  connection,
  onSaved,
  onCancel,
}: {
  connection: AnalyticsConnection | null;
  onSaved: (c: AnalyticsConnection) => void;
  onCancel: () => void;
}) {
  const [saved, setSaved] = useState<AnalyticsConnection | null>(connection);
  const [name, setName] = useState(connection?.name ?? '');
  const [account, setAccount] = useState(connection?.account_or_url ?? '');
  const [authType, setAuthType] = useState<'pat' | 'key_pair'>(
    connection?.auth_type === 'key_pair' ? 'key_pair' : 'pat',
  );
  const [secret, setSecret] = useState('');
  const [role, setRole] = useState(connection?.config?.role ?? '');
  const [warehouse, setWarehouse] = useState(connection?.config?.warehouse ?? '');
  const [database, setDatabase] = useState(connection?.config?.database ?? '');
  const [schema, setSchema] = useState(connection?.config?.schema ?? '');
  const [table, setTable] = useState(connection?.config?.table ?? '');
  const [columnMap, setColumnMap] = useState<AnalyticsColumnMap>(connection?.config?.column_map ?? {});
  const [watermark, setWatermark] = useState(connection?.config?.watermark_column ?? '');
  const [tables, setTables] = useState<AnalyticsDiscoverTable[]>([]);
  const [columns, setColumns] = useState<AnalyticsDiscoverColumn[]>([]);
  const [testResult, setTestResult] = useState<AnalyticsTestResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'discover' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const buildInput = (overrideTable?: { schema?: string; table?: string }) => ({
    name: name.trim(),
    account_or_url: account.trim(),
    auth_type: authType,
    ...(secret.trim() ? { secret: secret.trim() } : {}),
    config: {
      role: role.trim(),
      warehouse: warehouse.trim(),
      ...(database.trim() ? { database: database.trim() } : {}),
      ...((overrideTable?.schema ?? schema.trim()) ? { schema: overrideTable?.schema ?? schema.trim() } : {}),
      ...((overrideTable?.table ?? table.trim()) ? { table: overrideTable?.table ?? table.trim() } : {}),
      ...(watermark.trim() ? { watermark_column: watermark.trim() } : {}),
      ...(Object.keys(columnMap).length > 0 ? { column_map: columnMap } : {}),
    },
  });

  const persist = async (overrideTable?: { schema?: string; table?: string }): Promise<AnalyticsConnection> => {
    const res = saved
      ? await analyticsConnectorsApi.update('snowflake', saved.id, buildInput(overrideTable))
      : await analyticsConnectorsApi.create('snowflake', buildInput(overrideTable));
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
      setTestResult(await analyticsConnectorsApi.test('snowflake', c.id));
    } catch (e) {
      setError(analyticsErrorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const runDiscover = async (nextSchema?: string, nextTable?: string) => {
    setBusy('discover');
    setError(null);
    try {
      const c = await persist({ schema: nextSchema, table: nextTable });
      const res = await analyticsConnectorsApi.discover('snowflake', c.id, {
        schema: nextSchema ?? (schema.trim() || undefined),
        table: nextTable ?? (table.trim() || undefined),
      });
      setTables(res.tables ?? []);
      setColumns(res.columns ?? []);
    } catch (e) {
      setError(analyticsErrorInfo(e));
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
      setError(analyticsErrorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const missing =
    !name.trim() ||
    !account.trim() ||
    !role.trim() ||
    !warehouse.trim() ||
    (!secret.trim() && !saved?.has_secret);

  return (
    <form
      className="dbc-card dbc-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit Snowflake connection' : 'Add Snowflake connection'}
    >
      <div className="wide">
        <h3>{connection ? `Edit ${connection.name}` : 'Add Snowflake connection'}</h3>
      </div>
      <Notice tone="info">
        Read-only enforcement: runs <code>SELECT</code> statements only against <code>*.snowflakecomputing.com</code> using your read-only role &amp; warehouse (capped at 10,000 rows).
      </Notice>
      <ErrorBanner error={error} />

      <Field label="Name">
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Finance Warehouse" />
      </Field>
      <Field label="Account identifier" hint="Validated host: <account>.snowflakecomputing.com">
        <input type="text" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="xy12345.us-east-1" />
      </Field>
      <Field label="Read-only role" hint="Assign a SELECT-only Snowflake role.">
        <input type="text" value={role} onChange={(e) => setRole(e.target.value)} placeholder="BRAIN_READER" />
      </Field>
      <Field label="Warehouse">
        <input type="text" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} placeholder="ANALYTICS_WH" />
      </Field>
      <Field label="Database (optional)">
        <input type="text" value={database} onChange={(e) => setDatabase(e.target.value)} placeholder="ENTERPRISE_DW" />
      </Field>
      <Field label="Schema (optional)">
        <input type="text" value={schema} onChange={(e) => setSchema(e.target.value)} placeholder="PUBLIC" />
      </Field>
      <Field label="Authentication">
        <select value={authType} onChange={(e) => setAuthType(e.target.value as 'pat' | 'key_pair')}>
          <option value="pat">Programmatic Access Token (PAT)</option>
          <option value="key_pair">Key-pair JWT (JSON with user + private_key)</option>
        </select>
      </Field>

      <SecretInput
        label={authType === 'pat' ? 'Programmatic Access Token' : 'Key-pair JSON'}
        hint={authType === 'key_pair' ? 'JSON containing "user" and PEM "private_key". Encrypted at rest.' : 'Encrypted at rest and never shown again.'}
        value={secret}
        onChange={setSecret}
        multiline={authType === 'key_pair'}
        placeholder={saved?.has_secret ? 'Stored. Type to replace.' : authType === 'pat' ? 'Paste PAT token' : '{"user":"SVC_BRAIN","private_key":"-----BEGIN PRIVATE KEY-----..."}'}
      />

      <div className="dbc-actions wide">
        <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}>
          <Plug size={14} />
          {busy === 'test' ? 'Testing…' : 'Test connection'}
        </button>
        <button type="button" className="dbc-btn" onClick={() => void runDiscover()} disabled={busy !== null || missing}>
          <Search size={14} />
          {busy === 'discover' ? 'Discovering…' : 'Discover tables'}
        </button>
      </div>

      {testResult && !testResult.ok && (
        <Notice tone="crit">{testResult.message ?? 'Snowflake connection test failed.'}</Notice>
      )}
      {testResult?.ok && (
        <Notice tone="good">
          Connected to <code>{testResult.account}</code>. Read-only SELECT check succeeded.
        </Notice>
      )}

      <div className="ac-table-pick wide">
        <Field label="Table or view" hint="Pick a table/view from INFORMATION_SCHEMA.TABLES or type its name.">
          {tables.length > 0 ? (
            <select
              value={schema && table ? `${schema}.${table}` : table}
              onChange={(e) => {
                const val = e.target.value;
                const picked = tables.find((t) => `${t.schema}.${t.name}` === val);
                if (picked) {
                  setSchema(picked.schema ?? '');
                  setTable(picked.name);
                  if (picked.database && !database) setDatabase(picked.database);
                  void runDiscover(picked.schema, picked.name);
                } else {
                  setTable(val);
                }
              }}
              aria-label="Table or view"
            >
              <option value="">— Select table or view —</option>
              {tables.map((t) => (
                <option key={`${t.schema}.${t.name}`} value={`${t.schema}.${t.name}`}>
                  {t.schema}.{t.name} ({t.type})
                </option>
              ))}
            </select>
          ) : (
            <input type="text" value={table} onChange={(e) => setTable(e.target.value)} placeholder="KPI_METRICS" aria-label="Table or view" />
          )}
        </Field>
      </div>

      <div className="wide">
        <WarehouseColumnMapper
          columns={columns}
          columnMap={columnMap}
          watermark={watermark}
          onChangeMap={setColumnMap}
          onChangeWatermark={setWatermark}
        />
      </div>

      <div className="dbc-actions wide">
        <button type="button" className="dbc-btn" onClick={onCancel} disabled={busy !== null}>
          Cancel
        </button>
        <button type="submit" className="dbc-btn" data-variant="primary" disabled={busy !== null || missing}>
          <Save size={14} />
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
      </div>
      <div className="wide">
        <SecurityFootNote text="Credentials are sealed per tenant and never returned to the browser." />
      </div>
    </form>
  );
}

/** Snowflake analytics connector screen (`catalog_id: 'snowflake'`). */
export default function SnowflakeConnector() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<AnalyticsConnection[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: AnalyticsConnection | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<AnalyticsConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setConns((await analyticsConnectorsApi.list('snowflake')).connections ?? []);
      setError(null);
      setMigration(false);
    } catch (e) {
      const info = analyticsErrorInfo(e);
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
      const info = analyticsErrorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else setError(info);
    } finally {
      setBusy(null);
    }
  };

  if (migration) return <MigrationNotice />;

  if (view.kind === 'form') {
    return (
      <div className="dbc">
        <SnowflakeForm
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
      <section className="dbc-head">
        <div>
          <h2>
            <Database size={18} aria-hidden /> Snowflake
          </h2>
          <p>Read-only SQL API v2 queries against a table or view you choose, capped at 10,000 rows per sync.</p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} /> Add Snowflake connection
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

      {conns === null && !error && <div className="dbc-skeleton" style={{ minHeight: 140 }} />}

      {conns?.length === 0 && (
        <div className="dbc-card">
          <h3>No Snowflake connections yet</h3>
          <p className="dbc-muted">Connect a Snowflake account with a read-only role and Programmatic Access Token or key-pair JWT.</p>
          <div>
            <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
              <Plus size={14} /> Add Snowflake connection
            </button>
          </div>
        </div>
      )}

      {conns && conns.length > 0 && (
        <div className="ac-grid">
          {conns.map((c) => {
            const canSync = !!c.config?.table && !!c.config?.column_map?.external_ref && !!c.config?.column_map?.subject_ref;
            return (
              <AnalyticsConnectionCard
                key={c.id}
                conn={c}
                facts={[
                  ['Role / Warehouse', `${c.config?.role ?? '—'} · ${c.config?.warehouse ?? '—'}`],
                  ['Table', c.config?.table ? `${c.config?.schema ? `${c.config.schema}.` : ''}${c.config.table}` : 'Not selected'],
                ]}
                busy={busy}
                canSync={canSync}
                onTest={() =>
                  void act(`test:${c.id}`, async () => {
                    const r = await analyticsConnectorsApi.test('snowflake', c.id);
                    showToast(r.ok ? 'success' : 'error', r.ok ? 'Snowflake test succeeded.' : (r.message ?? 'Snowflake test failed.'));
                    await load();
                  })
                }
                onSync={() =>
                  void act(`sync:${c.id}`, async () => {
                    await analyticsConnectorsApi.sync('snowflake', c.id);
                    showToast('info', 'Snowflake sync started.');
                    await load();
                  })
                }
                onEdit={() => setView({ kind: 'form', connection: c })}
                onDelete={() => setConfirm(c)}
              />
            );
          })}
        </div>
      )}

      <DeleteConfirm
        target={confirm}
        busy={busy === `del:${confirm?.id}`}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) {
            void act(`del:${confirm.id}`, async () => {
              await analyticsConnectorsApi.remove('snowflake', confirm.id);
              setConfirm(null);
              showToast('success', 'Snowflake connection deleted.');
              await load();
            });
          }
        }}
      />
    </div>
  );
}
