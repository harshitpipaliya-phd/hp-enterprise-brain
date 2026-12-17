import { useCallback, useEffect, useState } from 'react';
import { FolderTree, Lock, Pencil, Plug, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import {
  storageConnectorsApi,
  type LocalFsConfigView,
  type LocalFsConnectionInput,
  type StorageConnection,
  type StorageRoot,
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

function LocalFsForm({
  connection,
  roots,
  onSaved,
  onCancel,
}: {
  connection: StorageConnection<LocalFsConfigView> | null;
  roots: StorageRoot[];
  onSaved: (c: StorageConnection) => void;
  onCancel: () => void;
}) {
  const [saved, setSaved] = useState<StorageConnection<LocalFsConfigView> | null>(connection);
  const [name, setName] = useState(connection?.name ?? '');
  const [root, setRoot] = useState(() => connection?.config.root || roots.find((r) => r.available)?.name || roots[0]?.name || '');
  const [subpath, setSubpath] = useState(connection?.config.subpath ?? '');
  const [testResult, setTestResult] = useState<StorageTestResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const buildInput = (): LocalFsConnectionInput => ({
    service: 'localfs',
    name: name.trim(),
    root: root.trim(),
    subpath: subpath.trim(),
  });

  const persist = async (): Promise<StorageConnection<LocalFsConfigView>> => {
    const res = saved
      ? await storageConnectorsApi.update(saved.id, buildInput())
      : await storageConnectorsApi.create(buildInput());
    const conn = res.connection as StorageConnection<LocalFsConfigView>;
    setSaved(conn);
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

  const missing = !name.trim() || !root.trim();

  return (
    <form
      className="dbc-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing && busy === null) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit Local File System connection' : 'Add Local File System connection'}
    >
      <h3>{connection ? `Edit ${connection.name}` : 'Add Local File System connection'}</h3>
      <Notice tone="info">
        Read-only: restricted to administrator-allowlisted server root directories. Path traversal (<code>..</code>),
        drive prefixes, and symlinks pointing outside the root are blocked.
      </Notice>
      <ErrorBanner error={error} />

      <div className="sc-cols">
        <Field label="Name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Shared Policies Folder" />
        </Field>
        <Field label="Allowed root" hint="Only directories configured in the server allow-list can be selected.">
          <select value={root} onChange={(e) => setRoot(e.target.value)}>
            {roots.length === 0 && <option value="">No allowed roots configured</option>}
            {roots.map((r) => (
              <option key={r.name} value={r.name}>
                {r.name} ({r.available ? 'ready' : !r.exists ? 'missing on server' : 'not readable'})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Relative subpath (optional)" hint="Leave empty to scan the entire allowed root, or enter a relative folder like policies/2026.">
          <input type="text" value={subpath} onChange={(e) => setSubpath(e.target.value)} placeholder="policies/2026" />
        </Field>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}>
          <Plug size={14} aria-hidden />
          {busy === 'test' ? 'Testing…' : 'Test folder'}
        </button>
      </div>

      {testResult && !testResult.ok && (
        <Notice tone="crit">
          <strong>{testResult.message ?? 'The folder check failed.'}</strong>
        </Notice>
      )}

      {testResult?.ok && (
        <div aria-label="Local folder test result">
          <Notice tone="good">
            Folder verified. Found {testResult.file_count_in_sample ?? 0} file(s) in sample scan.
            {testResult.skipped_symlinks ? ` Blocked ${testResult.skipped_symlinks} escaping symlink(s).` : ''}
          </Notice>
          {testResult.sample.length > 0 && (
            <div className="sc-scroll">
              <table className="sc-table" aria-label="Sample local files">
                <thead>
                  <tr><th>Path</th><th>Size</th><th>Content mode</th><th>Modified</th></tr>
                </thead>
                <tbody>
                  {testResult.sample.map((f, idx) => (
                    <tr key={f.path ?? idx}>
                      <td><code>{f.path}</code></td>
                      <td>{formatBytes(f.size)}</td>
                      <td>{f.text_eligible ? 'Text excerpt' : 'Metadata only'}</td>
                      <td>{formatDate(f.last_modified)}</td>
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

/** Local File System storage connector: allowlisted server roots, traversal/symlink containment, incremental mtime+size sync. */
export default function LocalFsConnector() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<Array<StorageConnection<LocalFsConfigView>> | null>(null);
  const [roots, setRoots] = useState<StorageRoot[]>([]);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: StorageConnection<LocalFsConfigView> | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<StorageConnection<LocalFsConfigView> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [listRes, rootsRes] = await Promise.all([
        storageConnectorsApi.list('localfs'),
        storageConnectorsApi.roots(),
      ]);
      setConns(listRes.connections as Array<StorageConnection<LocalFsConfigView>>);
      setRoots(rootsRes.roots ?? []);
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

  const syncIt = (c: StorageConnection<LocalFsConfigView>) =>
    act(`sync:${c.id}`, async () => {
      const r = await storageConnectorsApi.sync(c.id);
      setConns((list) => (list ?? []).map((x) => (x.id === c.id ? (r.connection as StorageConnection<LocalFsConfigView>) : x)));
      showToast('info', 'Folder sync started.');
      await load();
    });

  const remove = (c: StorageConnection<LocalFsConfigView>) =>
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
        <LocalFsForm
          connection={view.connection}
          roots={roots}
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
          <h2><FolderTree size={18} aria-hidden /> Local File System</h2>
          <p>
            Ingest documents from an administrator-allowlisted server folder, read-only. Containment checks block path
            traversal and symlink escapes on every directory and file.
          </p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} aria-hidden />Add folder connection
        </button>
      </section>

      {roots.length > 0 && (
        <div className="sc-meta" aria-label="Allowed roots">
          <Lock size={12} aria-hidden /> Allowed roots:{' '}
          {roots.map((r) => `${r.name} (${r.available ? 'ready' : 'unavailable'})`).join(' · ')}
        </div>
      )}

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
          <h3>No local folder connections yet</h3>
          <p>Pick an allowlisted server root and optional relative subpath to index documents incrementally.</p>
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
                    {c.config.root}{c.config.subpath ? `/${c.config.subpath}` : ''}
                  </small>
                </div>
                <Pill value={c.status} />
              </div>

              <dl className="dbc-facts">
                <div><dt>Indexed files</dt><dd>{c.record_count.toLocaleString()}</dd></div>
                <div><dt>Last sync</dt><dd>{c.last_sync_at ? `${formatDate(c.last_sync_at)} · ${c.last_sync_status ?? ''}` : 'Never'}</dd></div>
                <div><dt>Root</dt><dd>{c.config.root}</dd></div>
                <div><dt>Subpath</dt><dd className="sc-sub">{c.config.subpath || '/'}</dd></div>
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
          body="The folder connection is removed. Records already imported stay in the Brain."
          confirmLabel="Delete"
          busy={busy === `del:${confirm.id}`}
          onConfirm={() => void remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
