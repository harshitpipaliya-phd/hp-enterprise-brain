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

function BigQueryForm({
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
  const [projectId, setProjectId] = useState(connection?.account_or_url ?? '');
  const [saJson, setSaJson] = useState('');
  const [dataset, setDataset] = useState(connection?.config?.dataset ?? '');
  const [table, setTable] = useState(connection?.config?.table ?? '');
  const [columnMap, setColumnMap] = useState<AnalyticsColumnMap>(connection?.config?.column_map ?? {});
  const [watermark, setWatermark] = useState(connection?.config?.watermark_column ?? '');
  const [tables, setTables] = useState<AnalyticsDiscoverTable[]>([]);
  const [columns, setColumns] = useState<AnalyticsDiscoverColumn[]>([]);
  const [testResult, setTestResult] = useState<AnalyticsTestResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'discover' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const buildInput = (override?: { dataset?: string; table?: string }) => ({
    name: name.trim(),
    ...(projectId.trim() ? { account_or_url: projectId.trim() } : {}),
    auth_type: 'service_account' as const,
    ...(saJson.trim() ? { secret: saJson.trim() } : {}),
    config: {
      ...((override?.dataset ?? dataset.trim()) ? { dataset: override?.dataset ?? dataset.trim() } : {}),
      ...((override?.table ?? table.trim()) ? { table: override?.table ?? table.trim() } : {}),
      ...(watermark.trim() ? { watermark_column: watermark.trim() } : {}),
      ...(Object.keys(columnMap).length > 0 ? { column_map: columnMap } : {}),
    },
  });

  const persist = async (override?: { dataset?: string; table?: string }): Promise<AnalyticsConnection> => {
    const res = saved
      ? await analyticsConnectorsApi.update('bigquery', saved.id, buildInput(override))
      : await analyticsConnectorsApi.create('bigquery', buildInput(override));
    setSaved(res.connection);
    setProjectId(res.connection.account_or_url);
    setSaJson('');
    return res.connection;
  };

  const runTest = async () => {
    setBusy('test');
    setError(null);
    setTestResult(null);
    try {
      const c = await persist();
      setTestResult(await analyticsConnectorsApi.test('bigquery', c.id));
    } catch (e) {
      setError(analyticsErrorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const runDiscover = async (nextDataset?: string, nextTable?: string) => {
    setBusy('discover');
    setError(null);
    try {
      const c = await persist({ dataset: nextDataset, table: nextTable });
      const res = await analyticsConnectorsApi.discover('bigquery', c.id, {
        dataset: nextDataset ?? (dataset.trim() || undefined),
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

  const missing = !name.trim() || (!saJson.trim() && !saved?.has_secret);

  return (
    <form
      className="dbc-card dbc-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit BigQuery connection' : 'Add BigQuery connection'}
    >
      <div className="wide">
        <h3>{connection ? `Edit ${connection.name}` : 'Add Google BigQuery connection'}</h3>
      </div>
      <Notice tone="info">
        Read-only scope (<code>bigquery.readonly</code>) against <code>bigquery.googleapis.com</code>. Every sync runs a <strong>dry-run</strong> first and rejects queries scanning more than 1 GB.
      </Notice>
      <ErrorBanner error={error} />

      <Field label="Name">
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Analytics BigQuery" />
      </Field>
      <Field label="Project ID (optional if in JSON)" hint="Defaults to the service-account project_id.">
        <input type="text" value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="my-gcp-project" />
      </Field>

      <SecretInput
        label="Service-account JSON key"
        hint="Must contain client_email, private_key, and project_id. Sealed with your server key."
        value={saJson}
        onChange={setSaJson}
        multiline
        placeholder={saved?.has_secret ? 'Stored. Paste JSON to replace.' : '{"type":"service_account","project_id":"...","private_key":"-----BEGIN PRIVATE KEY-----...","client_email":"..."}'}
      />

      <div className="dbc-actions wide">
        <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}>
          <Plug size={14} />
          {busy === 'test' ? 'Testing…' : 'Test connection'}
        </button>
        <button type="button" className="dbc-btn" onClick={() => void runDiscover()} disabled={busy !== null || missing}>
          <Search size={14} />
          {busy === 'discover' ? 'Discovering…' : 'Discover datasets & tables'}
        </button>
      </div>

      {testResult && !testResult.ok && <Notice tone="crit">{testResult.message ?? 'BigQuery test failed.'}</Notice>}
      {testResult?.ok && (
        <Notice tone="good">
          Connected to project <code>{testResult.project_id}</code> ({testResult.dataset_count ?? 0} dataset(s) visible).
        </Notice>
      )}

      <div className="ac-table-pick wide">
        <div className="ac-map-grid">
          <Field label="Dataset">
            <input type="text" value={dataset} onChange={(e) => setDataset(e.target.value)} placeholder="analytics_prod" />
          </Field>
          <Field label="Table or view">
            {tables.length > 0 ? (
              <select
                value={dataset && table ? `${dataset}.${table}` : table}
                onChange={(e) => {
                  const val = e.target.value;
                  const picked = tables.find((t) => `${t.dataset}.${t.name}` === val);
                  if (picked && picked.dataset) {
                    setDataset(picked.dataset);
                    setTable(picked.name);
                    void runDiscover(picked.dataset, picked.name);
                  } else {
                    setTable(val);
                  }
                }}
                aria-label="Table or view"
              >
                <option value="">— Select table —</option>
                {tables.map((t) => (
                  <option key={`${t.dataset}.${t.name}`} value={`${t.dataset}.${t.name}`}>
                    {t.dataset}.{t.name} ({t.type})
                  </option>
                ))}
              </select>
            ) : (
              <input type="text" value={table} onChange={(e) => setTable(e.target.value)} placeholder="daily_metrics" aria-label="Table or view" />
            )}
          </Field>
        </div>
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
        <SecurityFootNote text="Service-account private keys are sealed at rest and never leave the server." />
      </div>
    </form>
  );
}

/** Google BigQuery analytics connector screen (`catalog_id: 'bigquery'`). */
export default function BigQueryConnector() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<AnalyticsConnection[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: AnalyticsConnection | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<AnalyticsConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setConns((await analyticsConnectorsApi.list('bigquery')).connections ?? []);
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
        <BigQueryForm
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
            <Database size={18} aria-hidden /> Google BigQuery
          </h2>
          <p>Read-only BigQuery tables with mandatory dry-run byte guard (1 GB default cap) and paginated SELECT reads.</p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} /> Add BigQuery connection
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
          <h3>No BigQuery connections yet</h3>
          <p className="dbc-muted">Paste a read-only Google Cloud service-account JSON key to inspect datasets and sync a table.</p>
          <div>
            <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
              <Plus size={14} /> Add BigQuery connection
            </button>
          </div>
        </div>
      )}

      {conns && conns.length > 0 && (
        <div className="ac-grid">
          {conns.map((c) => {
            const canSync =
              !!c.config?.dataset &&
              !!c.config?.table &&
              !!c.config?.column_map?.external_ref &&
              !!c.config?.column_map?.subject_ref;
            return (
              <AnalyticsConnectionCard
                key={c.id}
                conn={c}
                facts={[
                  ['Project', c.account_or_url || '—'],
                  ['Table', c.config?.dataset && c.config?.table ? `${c.config.dataset}.${c.config.table}` : 'Not selected'],
                ]}
                busy={busy}
                canSync={canSync}
                onTest={() =>
                  void act(`test:${c.id}`, async () => {
                    const r = await analyticsConnectorsApi.test('bigquery', c.id);
                    showToast(r.ok ? 'success' : 'error', r.ok ? 'BigQuery test succeeded.' : (r.message ?? 'BigQuery test failed.'));
                    await load();
                  })
                }
                onSync={() =>
                  void act(`sync:${c.id}`, async () => {
                    await analyticsConnectorsApi.sync('bigquery', c.id);
                    showToast('info', 'BigQuery sync started.');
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
              await analyticsConnectorsApi.remove('bigquery', confirm.id);
              setConfirm(null);
              showToast('success', 'BigQuery connection deleted.');
              await load();
            });
          }
        }}
      />
    </div>
  );
}
