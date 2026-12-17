import { useCallback, useEffect, useState } from 'react';
import { LineChart, Plug, Plus, Save, Search } from 'lucide-react';
import { analyticsConnectorsApi } from '../../../api/analyticsConnectors';
import type { AnalyticsConnection, AnalyticsDiscoverResult, AnalyticsTestResult } from '../../../api/analyticsConnectors';
import { useToast } from '../../Toast';
import {
  AnalyticsConnectionCard,
  analyticsErrorInfo,
  DeleteConfirm,
  MigrationNotice,
  SecretInput,
  SecurityFootNote,
} from './AnalyticsWarehouseShared';
import { ErrorBanner, Field, Notice } from './parts';
import type { ErrorInfo } from './helpers';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './AnalyticsConnectors.css';

function TableauForm({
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
  const [serverUrl, setServerUrl] = useState(connection?.account_or_url ?? 'https://');
  const [tokenName, setTokenName] = useState(connection?.config?.token_name ?? '');
  const [tokenSecret, setTokenSecret] = useState('');
  const [siteUrl, setSiteUrl] = useState(connection?.config?.site_content_url ?? '');
  const [apiVersion, setApiVersion] = useState(connection?.config?.api_version ?? '3.22');
  const [testResult, setTestResult] = useState<AnalyticsTestResult | null>(null);
  const [discovered, setDiscovered] = useState<AnalyticsDiscoverResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'discover' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const buildInput = () => ({
    name: name.trim(),
    account_or_url: serverUrl.trim(),
    auth_type: 'pat' as const,
    ...(tokenSecret.trim() ? { secret: tokenSecret.trim() } : {}),
    config: {
      token_name: tokenName.trim(),
      site_content_url: siteUrl.trim(),
      api_version: apiVersion.trim() || '3.22',
    },
  });

  const persist = async (): Promise<AnalyticsConnection> => {
    const res = saved
      ? await analyticsConnectorsApi.update('tableau', saved.id, buildInput())
      : await analyticsConnectorsApi.create('tableau', buildInput());
    setSaved(res.connection);
    setTokenSecret('');
    return res.connection;
  };

  const runTest = async () => {
    setBusy('test');
    setError(null);
    setTestResult(null);
    try {
      const c = await persist();
      setTestResult(await analyticsConnectorsApi.test('tableau', c.id));
    } catch (e) {
      setError(analyticsErrorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const runDiscover = async () => {
    setBusy('discover');
    setError(null);
    try {
      const c = await persist();
      setDiscovered(await analyticsConnectorsApi.discover('tableau', c.id));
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
    !/^https:\/\/.+/.test(serverUrl.trim()) ||
    !tokenName.trim() ||
    (!tokenSecret.trim() && !saved?.has_secret);

  return (
    <form
      className="dbc-card dbc-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit Tableau connection' : 'Add Tableau connection'}
    >
      <div className="wide">
        <h3>{connection ? `Edit ${connection.name}` : 'Add Tableau connection'}</h3>
      </div>

      <Notice tone="info">
        <strong>Metadata only:</strong> signs in via Tableau Personal Access Token over HTTPS (SSRF-guarded &amp; IP-pinned) and reads sites, projects, workbooks, views, and data sources.
      </Notice>
      <ErrorBanner error={error} />

      <Field label="Name">
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Tableau Cloud" />
      </Field>
      <Field label="Server URL" hint="HTTPS only (e.g. https://prod-useast-a.online.tableau.com).">
        <input type="text" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="https://10ax.online.tableau.com" inputMode="url" />
      </Field>
      <Field label="Site content URL" hint="Leave blank for Default site on Tableau Server.">
        <input type="text" value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} placeholder="acme-analytics" />
      </Field>
      <Field label="REST API version" hint="Default 3.22.">
        <input type="text" value={apiVersion} onChange={(e) => setApiVersion(e.target.value)} placeholder="3.22" />
      </Field>
      <Field label="Personal Access Token name">
        <input type="text" value={tokenName} onChange={(e) => setTokenName(e.target.value)} placeholder="enterprise-brain-ro" />
      </Field>

      <SecretInput
        label="Personal Access Token secret"
        hint="Write-only. Sealed per tenant with your server key."
        value={tokenSecret}
        onChange={setTokenSecret}
        placeholder={saved?.has_secret ? 'Stored. Type to replace.' : 'Paste PAT secret'}
      />

      <div className="dbc-actions wide">
        <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}>
          <Plug size={14} />
          {busy === 'test' ? 'Testing…' : 'Test connection'}
        </button>
        <button type="button" className="dbc-btn" onClick={() => void runDiscover()} disabled={busy !== null || missing}>
          <Search size={14} />
          {busy === 'discover' ? 'Discovering…' : 'Discover metadata'}
        </button>
      </div>

      {testResult && !testResult.ok && <Notice tone="crit">{testResult.message ?? 'Tableau connection test failed.'}</Notice>}
      {testResult?.ok && (
        <Notice tone="good">
          Signed in to Tableau site <code>{testResult.site_content_url || testResult.site_id}</code> ({testResult.project_count ?? 0} project(s)).
        </Notice>
      )}

      {discovered && (
        <div className="ac-table-pick wide">
          <strong>Discovered metadata</strong>
          <small className="dbc-muted">
            {discovered.projects?.length ?? 0} project(s) · {discovered.workbooks?.length ?? 0} workbook(s) · {discovered.views?.length ?? 0} view(s) · {discovered.datasources?.length ?? 0} data source(s)
          </small>
        </div>
      )}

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
        <SecurityFootNote text="PAT secrets are encrypted at rest and never returned to the browser." />
      </div>
    </form>
  );
}

/** Tableau Server / Tableau Cloud analytics connector screen (`catalog_id: 'tableau'`). */
export default function TableauConnector() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<AnalyticsConnection[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: AnalyticsConnection | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<AnalyticsConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setConns((await analyticsConnectorsApi.list('tableau')).connections ?? []);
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
        <TableauForm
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
            <LineChart size={18} aria-hidden /> Tableau
          </h2>
          <p>Metadata-only catalog of Tableau Server and Tableau Cloud sites, projects, workbooks, views, and data sources.</p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} /> Add Tableau connection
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
          <h3>No Tableau connections yet</h3>
          <p className="dbc-muted">Connect Tableau Cloud or Tableau Server using a Personal Access Token over HTTPS.</p>
          <div>
            <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
              <Plus size={14} /> Add Tableau connection
            </button>
          </div>
        </div>
      )}

      {conns && conns.length > 0 && (
        <div className="ac-grid">
          {conns.map((c) => (
            <AnalyticsConnectionCard
              key={c.id}
              conn={c}
              facts={[
                ['Site', c.config?.site_content_url || 'Default'],
                ['API version', c.config?.api_version || '3.22'],
              ]}
              busy={busy}
              canSync={!!c.config?.token_name && c.has_secret}
              onTest={() =>
                void act(`test:${c.id}`, async () => {
                  const r = await analyticsConnectorsApi.test('tableau', c.id);
                  showToast(r.ok ? 'success' : 'error', r.ok ? `Tableau test succeeded (${r.project_count ?? 0} projects).` : (r.message ?? 'Tableau test failed.'));
                  await load();
                })
              }
              onSync={() =>
                void act(`sync:${c.id}`, async () => {
                  await analyticsConnectorsApi.sync('tableau', c.id);
                  showToast('info', 'Tableau metadata sync started.');
                  await load();
                })
              }
              onEdit={() => setView({ kind: 'form', connection: c })}
              onDelete={() => setConfirm(c)}
            />
          ))}
        </div>
      )}

      <DeleteConfirm
        target={confirm}
        busy={busy === `del:${confirm?.id}`}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) {
            void act(`del:${confirm.id}`, async () => {
              await analyticsConnectorsApi.remove('tableau', confirm.id);
              setConfirm(null);
              showToast('success', 'Tableau connection deleted.');
              await load();
            });
          }
        }}
      />
    </div>
  );
}
