import { useCallback, useEffect, useState } from 'react';
import { Code2, Eye, EyeOff, FolderGit2, Pencil, Plug, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { ApiError } from '../../../api/client';
import { clgApi, type ClgConnection, type ClgConnectionInput, type ClgRepoItem } from '../../../api/catalogLineageGithub';
import { useToast } from '../../Toast';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import './DatabaseConnector.css';
import './ClgConnector.css';

const MAX_REPOS = 20;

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
  onSaved: (c: ClgConnection) => void;
  onCancel: () => void;
}

function GitHubForm({ connection, onSaved, onCancel }: FormProps) {
  const [saved, setSaved] = useState<ClgConnection | null>(connection);
  const [name, setName] = useState(connection?.name ?? '');
  const [useGhes, setUseGhes] = useState(() => !!connection?.base_url && connection.base_url !== 'https://api.github.com');
  const [baseUrl, setBaseUrl] = useState(connection?.base_url ?? 'https://api.github.com');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [repos, setRepos] = useState<ClgRepoItem[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() =>
    Array.isArray(connection?.config?.repos) ? (connection.config.repos as string[]).slice(0, MAX_REPOS) : [],
  );
  const [repoSearch, setRepoSearch] = useState('');
  const [busy, setBusy] = useState<'discover' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const payload = (): ClgConnectionInput => ({
    ...(saved ? {} : { service: 'github' }),
    name: name.trim(),
    base_url: useGhes ? baseUrl.trim() : 'https://api.github.com',
    ...(secret ? { secret } : {}),
    config: { repos: picked },
  });

  const persist = async (): Promise<ClgConnection> => {
    const res = saved ? await clgApi.update(saved.id, payload()) : await clgApi.create(payload());
    setSaved(res.connection);
    setSecret('');
    return res.connection;
  };

  const discoverRepos = async () => {
    setBusy('discover');
    setError(null);
    try {
      const c = await persist();
      const t = await clgApi.test(c.id);
      if (!t.ok) {
        setError({ message: t.message ?? 'GitHub connection test failed.', hint: null, code: t.error ?? null });
        return;
      }
      const d = await clgApi.repos(c.id);
      setRepos(d.repos ?? []);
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

  const toggleRepo = (fullName: string) => {
    setPicked((prev) => {
      if (prev.includes(fullName)) return prev.filter((x) => x !== fullName);
      if (prev.length >= MAX_REPOS) return prev;
      return [...prev, fullName];
    });
  };

  const missing =
    !name.trim() ||
    (useGhes && !/^https:\/\/.+/.test(baseUrl.trim())) ||
    (!secret && !saved?.has_secret);

  const visibleRepos = (repos ?? []).filter((r) => !repoSearch.trim() || r.full_name.toLowerCase().includes(repoSearch.trim().toLowerCase()));

  return (
    <form
      className="dbc-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit GitHub connection' : 'Add GitHub connection'}
    >
      <h3>{connection ? `Edit ${connection.name}` : 'Add GitHub connection'}</h3>
      <Notice tone="info">
        Read-only metadata: indexes bounded README excerpts, open/closed issues, pull requests, and releases for up to {MAX_REPOS} repositories. Never clones repositories or reads source code files.
      </Notice>
      <ErrorBanner error={error} />

      <div className="clg-cols">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Engineering GitHub" />
        </Field>
        <label className="dbc-field">
          <span>Fine-grained read-only Personal Access Token</span>
          <div className="clg-secret">
            <input
              type={showSecret ? 'text' : 'password'}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoComplete="new-password"
              placeholder={saved?.has_secret ? 'Stored. Type to replace.' : ''}
              aria-label="Personal Access Token"
            />
            <button
              type="button"
              className="dbc-btn"
              onClick={() => setShowSecret((s) => !s)}
              aria-label={showSecret ? 'Hide token' : 'Show token'}
            >
              {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
          <small>Encrypted with the server key and never shown again.</small>
        </label>
      </div>

      <label className="dbc-check">
        <input type="checkbox" checked={useGhes} onChange={(e) => setUseGhes(e.target.checked)} />
        <span>Use GitHub Enterprise Server (custom HTTPS host instead of api.github.com)</span>
      </label>

      {useGhes && (
        <Field label="GitHub Enterprise Server URL" hint="HTTPS only; validated against private/metadata IP addresses.">
          <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://github.example.com" inputMode="url" />
        </Field>
      )}

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={() => void discoverRepos()} disabled={busy !== null || missing}>
          <Plug size={14} />
          {busy === 'discover' ? 'Loading repositories…' : 'Test & load repositories'}
        </button>
      </div>

      {(repos !== null || picked.length > 0) && (
        <fieldset className="dbc-card" style={{ padding: 'var(--space-3)' }}>
          <legend>
            Repositories ({picked.length} / {MAX_REPOS} selected)
          </legend>
          {repos !== null && (
            <>
              <Field label="Filter repositories">
                <input type="search" value={repoSearch} onChange={(e) => setRepoSearch(e.target.value)} placeholder="org/repo" />
              </Field>
              <div className="clg-repo-list" role="group" aria-label="Available GitHub repositories">
                {visibleRepos.length === 0 ? (
                  <p className="clg-muted">No repositories match this filter.</p>
                ) : (
                  visibleRepos.map((repo) => {
                    const checked = picked.includes(repo.full_name);
                    const atLimit = !checked && picked.length >= MAX_REPOS;
                    return (
                      <label key={repo.full_name} className="clg-repo-item">
                        <input type="checkbox" aria-label={repo.full_name} checked={checked} disabled={atLimit} onChange={() => toggleRepo(repo.full_name)} />
                        <span className="clg-repo-meta">
                          <strong>{repo.full_name}</strong>
                          <small>{repo.private ? 'Private' : 'Public'}{repo.description ? ` · ${repo.description}` : ''}</small>
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </>
          )}
          {repos === null && picked.length > 0 && (
            <p className="clg-muted">Currently selected: {picked.join(', ')}. Click &ldquo;Test &amp; load repositories&rdquo; to change selection.</p>
          )}
        </fieldset>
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

/** GitHub connector screen (read-only PAT, up to 20 repositories). */
export default function GitHubConnector() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<ClgConnection[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: ClgConnection | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<ClgConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setConns((await clgApi.list({ group: 'github' })).connections);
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
          <p>The GitHub connector needs a database update. Ask an administrator to run the pending migrations.</p>
        </Notice>
      </div>
    );
  }

  if (view.kind === 'form') {
    return (
      <div className="dbc">
        <GitHubForm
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
      <section className="clg-head">
        <div>
          <h2>
            <Code2 size={18} aria-hidden /> GitHub
          </h2>
          <p>Index bounded README excerpts, issues, pull requests, and releases across up to {MAX_REPOS} repositories. Source files are never read.</p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} />
          Add GitHub connection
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
          <div className="dbc-grid" aria-label="Loading GitHub connections">
            {[0, 1].map((i) => (
              <div key={i} className="dbc-card dbc-skeleton" />
            ))}
          </div>
        )}
      </div>

      {conns?.length === 0 && (
        <div className="dbc-empty">
          <div className="dbc-empty-orb" aria-hidden />
          <h3>No GitHub connections yet</h3>
          <p>Connect a fine-grained read-only Personal Access Token and pick up to {MAX_REPOS} repositories to index engineering context.</p>
        </div>
      )}

      <div className="dbc-grid">
        {(conns ?? []).map((c) => {
          const running = c.last_sync_status === 'running';
          const repoCount = Array.isArray(c.config?.repos) ? c.config.repos.length : 0;
          return (
            <article key={c.id} className="dbc-card dbc-conn" aria-label={c.name}>
              <div className="dbc-card-top">
                <div>
                  <h3>{c.name}</h3>
                  <small className="clg-url">
                    <FolderGit2 size={12} aria-hidden /> {c.base_url ?? 'https://api.github.com'} · {repoCount} repo{repoCount === 1 ? '' : 's'}
                  </small>
                </div>
                <Pill value={c.status} />
              </div>

              <dl className="dbc-facts">
                <div>
                  <dt>Records</dt>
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
                <button
                  type="button"
                  className="dbc-btn"
                  data-variant="primary"
                  onClick={() => void syncIt(c)}
                  disabled={!!busy || running || repoCount === 0}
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
          body="The connection and its encrypted Personal Access Token will be deleted. Records already indexed stay in the Brain."
          confirmLabel="Delete"
          busy={busy === `del:${confirm.id}`}
          onConfirm={() => void remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
