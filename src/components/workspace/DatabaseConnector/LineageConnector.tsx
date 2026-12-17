import { useCallback, useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, GitBranch, Pencil, Plug, Plus, RefreshCw, RotateCw, Save, Trash2, Webhook } from 'lucide-react';
import { ApiError } from '../../../api/client';
import { clgApi, type ClgConnection, type ClgConnectionInput, type ClgTestResult, type ClgWebhookSecret } from '../../../api/catalogLineageGithub';
import { useToast } from '../../Toast';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import './DatabaseConnector.css';
import './ClgConnector.css';

type LineageProvider = 'dbt' | 'openlineage';

const PROVIDER_META: Record<LineageProvider, { title: string; subtitle: string; chips: string[] }> = {
  dbt: {
    title: 'dbt Cloud',
    subtitle: 'Pull projects, jobs, run durations/statuses, and Discovery API model descriptions & test results.',
    chips: ['*.getdbt.com', 'Service Token', 'Admin + Discovery API'],
  },
  openlineage: {
    title: 'OpenLineage',
    subtitle: 'Receive signed OpenLineage RunEvents from Airflow, Spark, dbt, or Marquez over HMAC webhook.',
    chips: ['Signed Webhook', '5-min Replay Guard', 'RunEvent Metadata'],
  },
};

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

function WebhookReveal({ hook, onDone }: { hook: ClgWebhookSecret; onDone: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* selectable text fallback */
    }
  };
  return (
    <div className="clg-reveal" role="status" aria-label="Webhook secret">
      <Notice tone="warn">
        <strong>Copy the signing secret now.</strong> It is stored encrypted and will not be shown again. Rotate it if lost.
      </Notice>
      <div className="clg-copy">
        <span>Webhook URL</span>
        <code>{hook.url}</code>
        <button type="button" className="dbc-btn" onClick={() => void copy('url', hook.url)}>
          <Copy size={13} />
          {copied === 'url' ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="clg-copy">
        <span>Signing secret</span>
        <code>{hook.secret}</code>
        <button type="button" className="dbc-btn" onClick={() => void copy('secret', hook.secret)}>
          <Copy size={13} />
          {copied === 'secret' ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div>
        <button type="button" className="dbc-btn" onClick={onDone}>
          I have saved the secret
        </button>
      </div>
    </div>
  );
}

function SigningHelp() {
  return (
    <details className="clg-help">
      <summary>How to sign an OpenLineage RunEvent</summary>
      <p>Send <code>POST</code> with an OpenLineage <code>RunEvent</code> JSON object (up to 1 MB) and two headers:</p>
      <ul>
        <li><code>X-EB-Timestamp</code>: current Unix time in seconds (5-minute replay window).</li>
        <li><code>X-EB-Signature</code>: <code>sha256=</code> followed by hex HMAC-SHA256 of <code>{'<timestamp>.<raw body>'}</code>.</li>
      </ul>
      <p>Required fields: <code>eventType</code>, <code>job</code> (<code>namespace</code>, <code>name</code>), <code>run</code> (<code>runId</code>), <code>inputs</code>, and <code>outputs</code>.</p>
    </details>
  );
}

interface FormProps {
  connection: ClgConnection | null;
  onSaved: (c: ClgConnection, hook?: ClgWebhookSecret) => void;
  onCancel: () => void;
}

function LineageForm({ connection, onSaved, onCancel }: FormProps) {
  const [saved, setSaved] = useState<ClgConnection | null>(connection);
  const [provider, setProvider] = useState<LineageProvider>((connection?.service as LineageProvider | undefined) ?? 'dbt');
  const [name, setName] = useState(connection?.name ?? '');
  const [baseUrl, setBaseUrl] = useState(connection?.base_url ?? 'https://cloud.getdbt.com');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [accountId, setAccountId] = useState(connection?.config?.account_id ? String(connection.config.account_id) : '');
  const [webhookEnabled, setWebhookEnabled] = useState(connection ? connection.webhook_enabled : true);
  const [test, setTest] = useState<ClgTestResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const buildPayload = (): ClgConnectionInput => {
    if (provider === 'openlineage') {
      return {
        ...(saved ? {} : { service: 'openlineage' }),
        name: name.trim(),
        webhook_enabled: webhookEnabled,
      };
    }

    const cfg = accountId.trim() && /^\d+$/.test(accountId.trim()) ? { account_id: Number(accountId.trim()) } : {};
    return {
      ...(saved ? {} : { service: 'dbt' }),
      name: name.trim(),
      base_url: baseUrl.trim(),
      ...(secret ? { secret } : {}),
      config: cfg,
    };
  };

  const persist = async () => {
    const res = saved ? await clgApi.update(saved.id, buildPayload()) : await clgApi.create(buildPayload());
    setSaved(res.connection);
    setSecret('');
    return res;
  };

  const runTest = async () => {
    setBusy('test');
    setError(null);
    setTest(null);
    try {
      const res = await persist();
      setTest(await clgApi.test(res.connection.id));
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
      const res = await persist();
      onSaved(res.connection, res.webhook);
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const missing =
    !name.trim() ||
    (provider === 'dbt' && (!/^https:\/\/.+/.test(baseUrl.trim()) || (!secret && !saved?.has_secret)));

  return (
    <form
      className="dbc-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit lineage connection' : 'Add lineage connection'}
    >
      <h3>{connection ? `Edit ${connection.name}` : 'Add Lineage connection'}</h3>

      {!saved && (
        <div className="dbc-source" role="radiogroup" aria-label="Lineage provider">
          {(['dbt', 'openlineage'] as const).map((p, idx) => (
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
                {p === 'dbt' ? <GitBranch size={24} /> : <Webhook size={24} />}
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
        Lineage metadata only: jobs, runs, model descriptions, test statuses, and OpenLineage dataset edges are stored—never warehouse table rows.
      </Notice>
      <ErrorBanner error={error} />

      <div className="clg-cols">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder={provider === 'dbt' ? 'dbt Cloud Prod' : 'Airflow OpenLineage'} />
        </Field>

        {provider === 'dbt' ? (
          <>
            <Field label="dbt Cloud URL" hint="Must be https://cloud.getdbt.com or https://<region>.getdbt.com.">
              <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} inputMode="url" />
            </Field>
            <label className="dbc-field">
              <span>Service token</span>
              <div className="clg-secret">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  autoComplete="new-password"
                  placeholder={saved?.has_secret ? 'Stored. Type to replace.' : ''}
                  aria-label="Service token"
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
              <small>Read-only dbt Cloud service token, encrypted at rest.</small>
            </label>
            <Field label="Account ID (optional)" hint="Leave empty to use the first accessible account.">
              <input value={accountId} onChange={(e) => setAccountId(e.target.value)} placeholder="12345" />
            </Field>
          </>
        ) : (
          <label className="dbc-check" style={{ alignSelf: 'center' }}>
            <input type="checkbox" checked={webhookEnabled} onChange={(e) => setWebhookEnabled(e.target.checked)} />
            <span>Enable signed OpenLineage webhook receiver</span>
          </label>
        )}
      </div>

      {provider === 'dbt' && (
        <div className="dbc-actions">
          <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}>
            <Plug size={14} />
            {busy === 'test' ? 'Testing…' : 'Test connection'}
          </button>
        </div>
      )}

      {test && !test.ok && (
        <Notice tone="crit">
          <strong>{test.message ?? 'The test failed.'}</strong>
          {test.status ? ` (HTTP ${test.status})` : ''}
        </Notice>
      )}
      {test?.ok && (
        <Notice tone="good">
          Connected to dbt Cloud. {test.sample.length} project(s) sampled.
        </Notice>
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

/** Data Lineage connector screen (dbt Cloud + OpenLineage signed webhook). */
export default function LineageConnector() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<ClgConnection[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: ClgConnection | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<ClgConnection | null>(null);
  const [reveal, setReveal] = useState<{ id: string; hook: ClgWebhookSecret } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setConns((await clgApi.list({ group: 'lineage' })).connections);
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

  const replace = (c: ClgConnection) => setConns((list) => (list ?? []).map((x) => (x.id === c.id ? c : x)));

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

  const rotate = (c: ClgConnection) =>
    act(`hook:${c.id}`, async () => {
      const r = await clgApi.rotateWebhook(c.id);
      replace(r.connection);
      if (r.webhook) setReveal({ id: c.id, hook: r.webhook });
    });

  const toggleHook = (c: ClgConnection, enabled: boolean) =>
    act(`hook:${c.id}`, async () => {
      const r = await clgApi.update(c.id, { webhook_enabled: enabled });
      replace(r.connection);
      if (r.webhook) setReveal({ id: c.id, hook: r.webhook });
    });

  if (migration) {
    return (
      <div className="dbc">
        <Notice tone="warn">
          <strong>One-time update needed</strong>
          <p>Lineage connectors need a database update. Ask an administrator to run the pending migrations.</p>
        </Notice>
      </div>
    );
  }

  if (view.kind === 'form') {
    return (
      <div className="dbc">
        <LineageForm
          connection={view.connection}
          onCancel={() => {
            setView({ kind: 'list' });
            void load();
          }}
          onSaved={(c, hook) => {
            setView({ kind: 'list' });
            if (hook) setReveal({ id: c.id, hook });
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
            <GitBranch size={18} aria-hidden /> dbt / OpenLineage
          </h2>
          <p>Track dbt Cloud models, runs, and test outcomes, or receive signed OpenLineage RunEvents from pipelines.</p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} />
          Add lineage connection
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
          <div className="dbc-grid" aria-label="Loading lineage connections">
            {[0, 1].map((i) => (
              <div key={i} className="dbc-card dbc-skeleton" />
            ))}
          </div>
        )}
      </div>

      {conns?.length === 0 && (
        <div className="dbc-empty">
          <div className="dbc-empty-orb" aria-hidden />
          <h3>No lineage connections yet</h3>
          <p>Connect dbt Cloud to pull jobs and model test status, or create an OpenLineage webhook endpoint.</p>
        </div>
      )}

      <div className="dbc-grid">
        {(conns ?? []).map((c) => {
          const running = c.last_sync_status === 'running';
          const hook = reveal?.id === c.id ? reveal.hook : null;
          const isOl = c.service === 'openlineage';
          return (
            <article key={c.id} className="dbc-card dbc-conn" aria-label={c.name}>
              <div className="dbc-card-top">
                <div>
                  <h3>{c.name}</h3>
                  <small className="clg-url">{isOl ? 'OpenLineage Webhook' : `dbt Cloud · ${c.base_url}`}</small>
                </div>
                <Pill value={c.status} />
              </div>

              <dl className="dbc-facts">
                <div>
                  <dt>Records</dt>
                  <dd>{c.record_count.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{isOl ? 'Last event' : 'Last sync'}</dt>
                  <dd>{c.last_sync_at ? `${formatDate(c.last_sync_at)} · ${c.last_sync_status}` : 'Never'}</dd>
                </div>
              </dl>

              {c.last_sync_message && <Notice tone={c.last_sync_status === 'failed' ? 'crit' : 'info'}>{c.last_sync_message}</Notice>}
              {c.status === 'error' && c.status_message && !c.last_sync_message && <Notice tone="crit">{c.status_message}</Notice>}

              <div className="dbc-actions">
                {!isOl && (
                  <button type="button" className="dbc-btn" data-variant="primary" onClick={() => void syncIt(c)} disabled={!!busy || running}>
                    <RefreshCw size={14} />
                    {running ? 'Syncing…' : 'Sync now'}
                  </button>
                )}
                <button type="button" className="dbc-btn" onClick={() => setView({ kind: 'form', connection: c })} disabled={!!busy}>
                  <Pencil size={14} />
                  Edit
                </button>
                <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirm(c)} disabled={!!busy}>
                  <Trash2 size={14} />
                  Delete
                </button>
              </div>

              {isOl && (
                <section className="clg-hook" aria-label={`Webhook for ${c.name}`}>
                  <h4>
                    <Webhook size={14} aria-hidden /> OpenLineage Webhook
                  </h4>
                  {hook && <WebhookReveal hook={hook} onDone={() => setReveal(null)} />}
                  {!hook && c.webhook_enabled && c.webhook_url && (
                    <>
                      <div className="clg-copy">
                        <span>URL</span>
                        <code>{c.webhook_url}</code>
                      </div>
                      <p className="clg-muted">The signing secret is shown only once. Rotate it to generate a new secret.</p>
                      <div className="dbc-actions">
                        <button type="button" className="dbc-btn" onClick={() => void rotate(c)} disabled={!!busy}>
                          <RotateCw size={14} />
                          Rotate secret
                        </button>
                        <button type="button" className="dbc-btn" onClick={() => void toggleHook(c, false)} disabled={!!busy}>
                          Disable
                        </button>
                      </div>
                    </>
                  )}
                  {!hook && !c.webhook_enabled && (
                    <div className="dbc-actions">
                      <button type="button" className="dbc-btn" onClick={() => void toggleHook(c, true)} disabled={!!busy}>
                        Enable webhook
                      </button>
                    </div>
                  )}
                  <SigningHelp />
                </section>
              )}
            </article>
          );
        })}
      </div>

      {confirm && (
        <ConfirmDialog
          title={`Delete "${confirm.name}"?`}
          body="The connection, its token or webhook secret will be deleted. Records already stored stay in the Brain."
          confirmLabel="Delete"
          busy={busy === `del:${confirm.id}`}
          onConfirm={() => void remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
