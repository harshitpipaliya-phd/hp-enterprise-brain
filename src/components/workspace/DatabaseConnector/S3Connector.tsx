import { useCallback, useEffect, useState } from 'react';
import { Cloud, Eye, EyeOff, Lock, Pencil, Plug, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import {
  storageConnectorsApi,
  type S3ConfigView,
  type S3ConnectionInput,
  type StorageConnection,
  type StorageTestResult,
} from '../../../api/storageConnectors';
import { ApiError } from '../../../api/client';
import { useToast } from '../../Toast';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './StorageConnectors.css';

const POLL_MS = 3000;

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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function S3Form({
  connection,
  onSaved,
  onCancel,
}: {
  connection: StorageConnection<S3ConfigView> | null;
  onSaved: (c: StorageConnection) => void;
  onCancel: () => void;
}) {
  const [saved, setSaved] = useState<StorageConnection<S3ConfigView> | null>(connection);
  const [name, setName] = useState(connection?.name ?? '');
  const [bucket, setBucket] = useState(connection?.config.bucket ?? '');
  const [region, setRegion] = useState(connection?.config.region ?? 'us-east-1');
  const [prefix, setPrefix] = useState(connection?.config.prefix ?? '');
  const [endpoint, setEndpoint] = useState(connection?.config.endpoint ?? '');
  const [accessKeyId, setAccessKeyId] = useState(connection?.config.access_key_id ?? '');
  const [secretKey, setSecretKey] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [testResult, setTestResult] = useState<StorageTestResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const buildInput = (): S3ConnectionInput => ({
    service: 's3',
    name: name.trim(),
    bucket: bucket.trim(),
    region: region.trim(),
    prefix: prefix.trim(),
    endpoint: endpoint.trim() || undefined,
    access_key_id: accessKeyId.trim(),
    ...(secretKey ? { secret_access_key: secretKey } : {}),
  });

  const persist = async (): Promise<StorageConnection<S3ConfigView>> => {
    const res = saved
      ? await storageConnectorsApi.update(saved.id, buildInput())
      : await storageConnectorsApi.create(buildInput());
    const conn = res.connection as StorageConnection<S3ConfigView>;
    setSaved(conn);
    setSecretKey('');
    return conn;
  };

  const runTest = async () => {
    setBusy('test');
    setError(null);
    setTestResult(null);
    try {
      const c = await persist();
      setTestResult(await storageConnectorsApi.test(c.id));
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
      onSaved(await persist());
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const missing =
    !name.trim() ||
    !bucket.trim() ||
    !region.trim() ||
    !accessKeyId.trim() ||
    (!secretKey && !saved?.config.has_secret);

  return (
    <form
      className="dbc-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing && busy === null) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit Amazon S3 connection' : 'Add Amazon S3 connection'}
    >
      <h3>{connection ? `Edit ${connection.name}` : 'Add Amazon S3 connection'}</h3>
      <Notice tone="info">
        Read-only: signs ListObjectsV2 and GetObject requests server-side with AWS SigV4. Text-like files up to 2 MB
        are excerpted; PDF, Office, and binary objects are indexed by metadata.
      </Notice>
      <ErrorBanner error={error} />

      <div className="sc-cols">
        <Field label="Name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Production Docs Bucket" />
        </Field>
        <Field label="Bucket">
          <input type="text" value={bucket} onChange={(e) => setBucket(e.target.value)} placeholder="my-company-docs" />
        </Field>
        <Field label="Region" hint="For example us-east-1 or ap-south-1.">
          <input type="text" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="us-east-1" />
        </Field>
        <Field label="Prefix (optional)" hint="Limit scanning to objects under this key prefix.">
          <input type="text" value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="policies/" />
        </Field>
        <Field label="Custom endpoint (optional)" hint="https:// only for S3-compatible stores. Private/metadata IPs are blocked.">
          <input type="text" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="https://s3.example.com" />
        </Field>
        <Field label="Access Key ID">
          <input type="text" value={accessKeyId} onChange={(e) => setAccessKeyId(e.target.value)} autoComplete="off" spellCheck={false} placeholder="AKIA..." />
        </Field>
        <div className="dbc-field">
          <span>Secret Access Key</span>
          <div className="sc-secret">
            <input
              type={showSecret ? 'text' : 'password'}
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              autoComplete="new-password"
              spellCheck={false}
              aria-label="Secret Access Key"
              placeholder={saved?.config.has_secret ? 'Stored. Type to replace.' : 'Paste secret access key'}
            />
            <button
              type="button"
              className="dbc-btn"
              onClick={() => setShowSecret((v) => !v)}
              aria-label={showSecret ? 'Hide secret' : 'Show secret'}
              aria-pressed={showSecret}
            >
              {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
          <small><Lock size={11} aria-hidden /> Encrypted at rest and never shown again.</small>
        </div>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}>
          <Plug size={14} aria-hidden />
          {busy === 'test' ? 'Testing…' : 'Test connection'}
        </button>
      </div>

      {testResult && !testResult.ok && (
        <Notice tone="crit">
          <strong>{testResult.message ?? 'The S3 test failed.'}</strong>
          {testResult.status ? ` (HTTP ${testResult.status})` : ''}
        </Notice>
      )}

      {testResult?.ok && (
        <div aria-label="S3 test result">
          <Notice tone="good">
            Connected (HTTP {testResult.status ?? 200}). Found {testResult.object_count_in_page ?? 0} object(s) in sample page.
          </Notice>
          {testResult.sample.length > 0 && (
            <div className="sc-scroll">
              <table className="sc-table" aria-label="Sample S3 objects">
                <thead>
                  <tr><th>Key</th><th>Size</th><th>Content mode</th><th>Modified</th></tr>
                </thead>
                <tbody>
                  {testResult.sample.map((o, idx) => (
                    <tr key={o.key ?? idx}>
                      <td><code>{o.key}</code></td>
                      <td>{formatBytes(o.size)}</td>
                      <td>{o.text_eligible ? 'Text excerpt' : 'Metadata only'}</td>
                      <td>{formatDate(o.last_modified)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={onCancel} disabled={busy !== null}>Cancel</button>
        <button type="submit" className="dbc-btn" data-variant="primary" disabled={busy !== null || missing}>
          <Save size={14} aria-hidden />
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

/** Amazon S3 storage connector: many bucket connections per tenant, read-only SigV4, incremental sync. */
export default function S3Connector() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<Array<StorageConnection<S3ConfigView>> | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: StorageConnection<S3ConfigView> | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<StorageConnection<S3ConfigView> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await storageConnectorsApi.list('s3');
      setConns(res.connections as Array<StorageConnection<S3ConfigView>>);
      setError(null);
      setMigration(false);
    } catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else setError(info);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const anyRunning = (conns ?? []).some((c) => c.status === 'syncing' || c.last_sync_status === 'running');
  useEffect(() => {
    if (!anyRunning) return;
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [anyRunning, load]);

  const act = async (key: string, fn: () => Promise<void>) => {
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
  };

  const syncIt = (c: StorageConnection<S3ConfigView>) =>
    act(`sync:${c.id}`, async () => {
      const r = await storageConnectorsApi.sync(c.id);
      setConns((list) => (list ?? []).map((x) => (x.id === c.id ? (r.connection as StorageConnection<S3ConfigView>) : x)));
      showToast('info', 'S3 sync started.');
      await load();
    });

  const remove = (c: StorageConnection<S3ConfigView>) =>
    act(`del:${c.id}`, async () => {
      await storageConnectorsApi.remove(c.id);
      setConfirm(null);
      showToast('success', `"${c.name}" deleted. Imported records are kept.`);
      await load();
    });

  if (migration) {
    return (
      <div className="dbc sc">
        <Notice tone="warn">
          <strong>One-time update needed</strong>
          <p>Storage connectors need a database update. Ask an administrator to run <code>php artisan migrate</code>.</p>
        </Notice>
      </div>
    );
  }

  if (view.kind === 'form') {
    return (
      <div className="dbc sc">
        <S3Form
          connection={view.connection}
          onCancel={() => { setView({ kind: 'list' }); void load(); }}
          onSaved={(c) => { setView({ kind: 'list' }); showToast('success', `"${c.name}" saved.`); void load(); }}
        />
      </div>
    );
  }

  return (
    <div className="dbc sc">
      <section className="sc-head">
        <div>
          <h2><Cloud size={18} aria-hidden /> Amazon S3</h2>
          <p>
            Index documents from S3 or S3-compatible buckets using read-only AWS SigV4 requests. Text-like files
            (&le; 2 MB) are excerpted; binary files are indexed by metadata.
          </p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} aria-hidden />Add S3 connection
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
          <h3>No S3 connections yet</h3>
          <p>Connect an S3 bucket to index documents incrementally by LastModified and ETag.</p>
        </div>
      )}

      <div className="dbc-grid">
        {(conns ?? []).map((c) => {
          const running = c.status === 'syncing' || c.last_sync_status === 'running';
          return (
            <article key={c.id} className="dbc-card dbc-conn" aria-label={c.name}>
              <div className="dbc-card-top">
                <div>
                  <h3>{c.name}</h3>
                  <small className="sc-sub">
                    s3://{c.config.bucket}
                    {c.config.prefix ? `/${c.config.prefix}` : ''} · {c.config.region}
                  </small>
                </div>
                <Pill value={c.status} />
              </div>

              <dl className="dbc-facts">
                <div><dt>Indexed objects</dt><dd>{c.record_count.toLocaleString()}</dd></div>
                <div><dt>Last sync</dt><dd>{c.last_sync_at ? `${formatDate(c.last_sync_at)} · ${c.last_sync_status ?? ''}` : 'Never'}</dd></div>
                <div><dt>Endpoint</dt><dd className="sc-sub">{c.config.endpoint ?? 'AWS S3 default'}</dd></div>
                <div><dt>Credentials</dt><dd>{c.config.has_secret ? 'Secret stored' : 'Missing secret'}</dd></div>
              </dl>

              {running && <div className="gd-progress" role="status" aria-label="Sync in progress"><i /></div>}
              {c.last_sync_message && <Notice tone={c.last_sync_status === 'failed' ? 'crit' : 'info'}>{c.last_sync_message}</Notice>}
              {c.status === 'error' && c.status_message && !c.last_sync_message && <Notice tone="crit">{c.status_message}</Notice>}

              <div className="dbc-actions">
                <button type="button" className="dbc-btn" data-variant="primary" onClick={() => void syncIt(c)} disabled={!!busy || running}>
                  <RefreshCw size={14} aria-hidden className={running ? 'gd-spin' : undefined} />
                  {running ? 'Syncing…' : 'Sync now'}
                </button>
                <button type="button" className="dbc-btn" onClick={() => setView({ kind: 'form', connection: c })} disabled={!!busy || running}>
                  <Pencil size={14} aria-hidden />Edit
                </button>
                <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirm(c)} disabled={!!busy || running}>
                  <Trash2 size={14} aria-hidden />Delete
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Delete "${confirm.name}"?`}
          body="The connection and its encrypted credentials are removed. Records already imported stay in the Brain."
          confirmLabel="Delete"
          busy={busy === `del:${confirm.id}`}
          onConfirm={() => void remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
