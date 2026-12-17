import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Check, Copy, LogIn, Plus, Save } from 'lucide-react';
import { analyticsConnectorsApi } from '../../../api/analyticsConnectors';
import type { AnalyticsConnection } from '../../../api/analyticsConnectors';
import { useToast } from '../../Toast';
import {
  AnalyticsConnectionCard,
  analyticsErrorInfo,
  DeleteConfirm,
  MigrationNotice,
  SecretInput,
  SecurityFootNote,
  type AnalyticsCallback,
} from './AnalyticsWarehouseShared';
import { ErrorBanner, Field, Notice } from './parts';
import type { ErrorInfo } from './helpers';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './AnalyticsConnectors.css';

const CALLBACK_REASONS: Record<string, string> = {
  bad_state: 'The Power BI sign-in link expired. Start again from Connect Power BI.',
  authorization_failed: 'Microsoft Entra did not complete Power BI sign-in. Check the app permissions and try again.',
  not_configured: 'Power BI OAuth app credentials are missing. Enter Client ID and Client Secret first.',
};

function PowerBiForm({
  connection,
  redirectUri,
  hasMsSettings,
  onSaved,
  onCancel,
}: {
  connection: AnalyticsConnection | null;
  redirectUri: string;
  hasMsSettings: boolean;
  onSaved: (c: AnalyticsConnection) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(connection?.name ?? 'Power BI');
  const [clientId, setClientId] = useState(connection?.config?.client_id ?? '');
  const [clientSecret, setClientSecret] = useState('');
  const [directory, setDirectory] = useState(connection?.config?.directory ?? 'organizations');
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string; type: string; state: string }>>([]);
  const [pickedIds, setPickedIds] = useState<string[]>(connection?.config?.workspace_ids ?? []);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<'save' | 'connect' | 'discover' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const copyUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* selectable fallback */
    }
  };

  const buildInput = () => ({
    name: name.trim() || 'Power BI',
    auth_type: 'oauth' as const,
    ...(clientSecret.trim() ? { secret: clientSecret.trim() } : {}),
    config: {
      ...(clientId.trim() ? { client_id: clientId.trim() } : {}),
      ...(directory.trim() ? { directory: directory.trim() } : {}),
      workspace_ids: pickedIds,
    },
  });

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      const res = connection
        ? await analyticsConnectorsApi.update('powerbi', connection.id, buildInput())
        : await analyticsConnectorsApi.create('powerbi', buildInput());
      setClientSecret('');
      onSaved(res.connection);
    } catch (e) {
      setError(analyticsErrorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const startOAuth = async () => {
    setBusy('connect');
    setError(null);
    try {
      const res = await analyticsConnectorsApi.powerbiConnect({
        ...(connection ? { connection_id: connection.id } : { name: name.trim() || 'Power BI' }),
        ...(clientId.trim() ? { client_id: clientId.trim() } : {}),
        ...(clientSecret.trim() ? { client_secret: clientSecret.trim() } : {}),
        ...(directory.trim() ? { directory: directory.trim() } : {}),
      });
      window.location.assign(res.url);
    } catch (e) {
      setError(analyticsErrorInfo(e));
      setBusy(null);
    }
  };

  const discoverWorkspaces = async () => {
    if (!connection) return;
    setBusy('discover');
    setError(null);
    try {
      const res = await analyticsConnectorsApi.discover('powerbi', connection.id);
      setWorkspaces(res.workspaces ?? []);
    } catch (e) {
      setError(analyticsErrorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const toggleWorkspace = (id: string) =>
    setPickedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const canConnect = hasMsSettings || (!!clientId.trim() && (!!clientSecret.trim() || !!connection?.has_secret));

  return (
    <form
      className="dbc-card dbc-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void save();
      }}
      autoComplete="off"
      aria-label={connection ? 'Edit Power BI connection' : 'Add Power BI connection'}
    >
      <div className="wide">
        <h3>{connection ? `Edit ${connection.name}` : 'Add Power BI connection'}</h3>
      </div>

      <Notice tone="info">
        <strong>Metadata only:</strong> reads workspaces, reports, datasets, dashboards, owners, endorsement, and last refresh status via <code>api.powerbi.com</code>. Dataset row contents are never read.
      </Notice>
      <ErrorBanner error={error} />

      {hasMsSettings && (
        <Notice tone="good">
          An existing Microsoft Entra app is configured for this organization. You can connect directly or override with a Power BI-specific app below.
        </Notice>
      )}

      {redirectUri && (
        <div className="dbc-field wide">
          <span>OAuth Redirect URI</span>
          <span className="gd-uri">
            <code>{redirectUri}</code>
            <button type="button" className="dbc-btn" onClick={() => void copyUri()}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </span>
        </div>
      )}

      <Field label="Name">
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Corporate Power BI" />
      </Field>
      <Field label="Entra Directory" hint="organizations, common, domain, or tenant GUID.">
        <input type="text" value={directory} onChange={(e) => setDirectory(e.target.value)} placeholder="organizations" />
      </Field>
      <Field label="Client ID (optional if Microsoft 365 app is configured)">
        <input type="text" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" />
      </Field>

      <SecretInput
        label="Client secret (optional if Microsoft 365 app is configured)"
        hint="Write-only. Sealed per tenant with your server key."
        value={clientSecret}
        onChange={setClientSecret}
        placeholder={connection?.has_secret ? 'Stored. Type to replace.' : 'Paste Entra client secret'}
      />

      {connection?.config?.oauth_connected && (
        <div className="wide">
          <div className="dbc-actions">
            <button type="button" className="dbc-btn" onClick={() => void discoverWorkspaces()} disabled={busy !== null}>
              {busy === 'discover' ? 'Loading workspaces…' : 'Load Power BI workspaces'}
            </button>
            <small className="dbc-muted">Leave all unchecked to scan all accessible workspaces (up to 20).</small>
          </div>
          {workspaces.length > 0 && (
            <ul className="ac-meta-list" aria-label="Power BI workspaces" style={{ marginTop: 10 }}>
              {workspaces.map((w) => (
                <li key={w.id}>
                  <label>
                    <input type="checkbox" checked={pickedIds.includes(w.id)} onChange={() => toggleWorkspace(w.id)} />
                    <span>{w.name}</span>
                  </label>
                  <small className="dbc-muted">{w.type}</small>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="dbc-actions wide">
        <button type="button" className="dbc-btn" onClick={onCancel} disabled={busy !== null}>
          Cancel
        </button>
        <button type="submit" className="dbc-btn" disabled={busy !== null || !name.trim()}>
          <Save size={14} />
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => void startOAuth()} disabled={busy !== null || !canConnect}>
          <LogIn size={14} />
          {busy === 'connect' ? 'Redirecting…' : 'Connect Power BI'}
        </button>
      </div>
      <div className="wide">
        <SecurityFootNote text="OAuth tokens are encrypted per tenant and never sent back to the browser." />
      </div>
    </form>
  );
}

/** Power BI analytics connector screen (`catalog_id: 'powerbi'`). */
export default function PowerBiConnector({ callback = null }: { callback?: AnalyticsCallback }) {
  const { showToast } = useToast();
  const [conns, setConns] = useState<AnalyticsConnection[] | null>(null);
  const [redirectUri, setRedirectUri] = useState('');
  const [hasMsSettings, setHasMsSettings] = useState(false);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [cbNotice, setCbNotice] = useState<AnalyticsCallback>(callback && callback.status !== 'connected' ? callback : null);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: AnalyticsConnection | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<AnalyticsConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await analyticsConnectorsApi.list('powerbi');
      setConns(res.connections ?? []);
      setRedirectUri(res.redirect_uri ?? '');
      setHasMsSettings(!!res.has_ms_settings);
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

  useEffect(() => {
    if (callback?.status === 'connected') {
      showToast('success', 'Power BI connected. You can sync workspace metadata now.');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
        <PowerBiForm
          connection={view.connection}
          redirectUri={redirectUri}
          hasMsSettings={hasMsSettings}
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
            <BarChart3 size={18} aria-hidden /> Power BI
          </h2>
          <p>Metadata-only catalog of Power BI workspaces, reports, datasets, dashboards, owners, endorsement, and refresh status.</p>
        </div>
        <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
          <Plus size={14} /> Add Power BI connection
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

      {cbNotice?.status === 'denied' && (
        <Notice tone="warn">
          Power BI sign-in was cancelled, so nothing was connected.{' '}
          <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>
            Dismiss
          </button>
        </Notice>
      )}
      {cbNotice?.status === 'error' && (
        <Notice tone="crit">
          Power BI sign-in failed. {(cbNotice.reason && CALLBACK_REASONS[cbNotice.reason]) || 'Check your Entra app configuration and try again.'}{' '}
          <button type="button" className="dbc-btn" onClick={() => setCbNotice(null)}>
            Dismiss
          </button>
        </Notice>
      )}

      {conns === null && !error && <div className="dbc-skeleton" style={{ minHeight: 140 }} />}

      {conns?.length === 0 && (
        <div className="dbc-card">
          <h3>No Power BI connections yet</h3>
          <p className="dbc-muted">Authorize read-only Power BI metadata access via Microsoft Entra OAuth.</p>
          <div className="dbc-actions">
            <button type="button" className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>
              <Plus size={14} /> Add Power BI connection
            </button>
          </div>
        </div>
      )}

      {conns && conns.length > 0 && (
        <div className="ac-grid">
          {conns.map((c) => {
            const connected = !!c.config?.oauth_connected && c.status !== 'reauthorize';
            const wsCount = c.config?.workspace_ids?.length ?? 0;
            return (
              <AnalyticsConnectionCard
                key={c.id}
                conn={c}
                facts={[
                  ['Scope', wsCount > 0 ? `${wsCount} workspace(s)` : 'All accessible workspaces'],
                  ['Ingest mode', 'Metadata only'],
                ]}
                busy={busy}
                canSync={connected}
                extraAction={
                  <button
                    type="button"
                    className="dbc-btn"
                    onClick={() =>
                      void act(`connect:${c.id}`, async () => {
                        const r = await analyticsConnectorsApi.powerbiConnect({ connection_id: c.id });
                        window.location.assign(r.url);
                      })
                    }
                    disabled={busy !== null}
                  >
                    <LogIn size={14} />
                    {connected ? 'Reconnect' : 'Connect Power BI'}
                  </button>
                }
                onTest={() =>
                  void act(`test:${c.id}`, async () => {
                    const r = await analyticsConnectorsApi.test('powerbi', c.id);
                    showToast(r.ok ? 'success' : 'error', r.ok ? `Power BI test succeeded (${r.workspace_count ?? 0} workspaces).` : (r.message ?? 'Power BI test failed.'));
                    await load();
                  })
                }
                onSync={() =>
                  void act(`sync:${c.id}`, async () => {
                    await analyticsConnectorsApi.sync('powerbi', c.id);
                    showToast('info', 'Power BI metadata sync started.');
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
              await analyticsConnectorsApi.remove('powerbi', confirm.id);
              setConfirm(null);
              showToast('success', 'Power BI connection deleted.');
              await load();
            });
          }
        }}
      />
    </div>
  );
}
