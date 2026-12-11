import ConnectorHero from './ConnectorHero';
import { tilt } from './tilt';
import { useCallback, useEffect, useState } from 'react';
import { Database, Eye, History, ListChecks, Pencil, Plug, RefreshCw, Unplug } from 'lucide-react';
import { dbConnectorApi } from '../../../api/dbConnector';
import type { DbConnection, DriverInfo } from '../../../api/dbConnector';
import { useToast } from '../../Toast';
import ConnectionForm from './ConnectionForm';
import MappingWizard from './MappingWizard';
import SyncHistory from './SyncHistory';
import { ConfirmDialog, ErrorBanner, Notice, Pill } from './parts';
import { errorInfo, formatDate, type ErrorInfo } from './helpers';
import './DatabaseConnector.css';

type View =
  | { kind: 'list' }
  | { kind: 'form'; connection: DbConnection | null }
  | { kind: 'wizard'; connection: DbConnection; step: number }
  | { kind: 'history'; connection: DbConnection };

export default function DatabaseConnector() {
  const { showToast } = useToast();
  const [view, setView] = useState<View>({ kind: 'list' });
  const [connections, setConnections] = useState<DbConnection[] | null>(null);
  const [drivers, setDrivers] = useState<DriverInfo[]>([]);
  const [org, setOrg] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<DbConnection | null>(null);

  const refresh = useCallback(async () => {
    try { setConnections((await dbConnectorApi.list()).connections ?? []); setError(null); } catch (e) { setError(errorInfo(e)); setConnections((c) => c ?? []); }
  }, []);

  useEffect(() => {
    void refresh();
    dbConnectorApi.drivers().then((r) => setDrivers(r.drivers ?? [])).catch((e) => setError(errorInfo(e)));
    dbConnectorApi.context().then((r) => setOrg(r.organization)).catch(() => setOrg(null));
  }, [refresh]);

  const replace = (c: DbConnection) => setConnections((list) => (list ?? []).map((x) => (x.id === c.id ? c : x)));
  const back = () => { setView({ kind: 'list' }); void refresh(); };

  const act = async (c: DbConnection, key: string, fn: () => Promise<void>) => {
    setBusy(`${c.id}:${key}`); setError(null);
    try { await fn(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(null); }
  };

  const testIt = (c: DbConnection) => act(c, 'test', async () => {
    const r = await dbConnectorApi.test(c.id);
    showToast(r.ok ? 'success' : 'error', r.ok ? `${c.name}: connection works.` : (r.message ?? `${c.name}: test failed.`));
    await refresh();
  });
  const syncIt = (c: DbConnection) => act(c, 'sync', async () => {
    await dbConnectorApi.sync(c.id);
    showToast('info', 'Sync started.');
    setView({ kind: 'history', connection: c });
  });
  const schedule = (c: DbConnection, enabled: boolean) => act(c, 'schedule', async () => { replace((await dbConnectorApi.schedule(c.id, enabled)).connection); });
  const disconnect = (c: DbConnection) => act(c, 'disconnect', async () => {
    await dbConnectorApi.remove(c.id); setConfirm(null); showToast('success', `${c.name} disconnected.`); await refresh();
  });

  if (view.kind === 'form') {
    return <div className="dbc"><ConnectionForm drivers={drivers} connection={view.connection} onCancel={back} onSaved={(c) => { showToast('success', `${c.name} saved.`); back(); }} /></div>;
  }
  if (view.kind === 'wizard') {
    return <div className="dbc"><MappingWizard connection={view.connection} organization={org} startStep={view.step} onClose={back} onConnectionChange={(c) => { replace(c); setView({ kind: 'wizard', connection: c, step: view.step }); }} onSynced={(c) => setView({ kind: 'history', connection: c })} /></div>;
  }
  if (view.kind === 'history') return <div className="dbc"><SyncHistory connection={view.connection} onBack={back} /></div>;

  return (
    <div className="dbc">
      <ConnectorHero orgName={org?.name} orgId={org?.id} onAdd={() => setView({ kind: 'form', connection: null })} />
      <ErrorBanner error={error} />
      <div aria-live="polite">{connections === null && <div className="dbc-grid" aria-label="Loading connections">{[0, 1].map((i) => <div key={i} className="dbc-card dbc-skeleton" style={{ ['--i' as string]: i }} />)}</div>}</div>
      {connections?.length === 0 && (
        <div className="dbc-empty">
          <div className="dbc-empty-orb" aria-hidden />
          <h3>No connections yet</h3>
          <p>Add your first database to start turning its records into intelligence.</p>
          <button className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}>Add your first connection</button>
        </div>
      )}
      <div className="dbc-grid">
        {connections?.map((c, idx) => {
          const isBusy = (k: string) => busy === `${c.id}:${k}`;
          const mapped = c.mapping_status === 'approved';
          return (
            <article key={c.id} className="dbc-card dbc-conn" data-status={c.status} aria-label={c.name} style={{ ['--i' as string]: idx }} {...tilt}>
              <div className="dbc-card-top">
                <div><h3><Database size={15} aria-hidden /> {c.name}</h3><div className="dbc-mono">{c.driver} · {c.host_label}</div></div>
                <Pill value={c.status} />
              </div>
              {c.status_message && c.status !== 'connected' && <p className="dbc-muted">{c.status_message}</p>}
              <dl className="dbc-facts">
                <div><dt>Brain organization</dt><dd>{org && (!c.brain_organization_id || c.brain_organization_id === org.id) ? <>{org.name} <span className="dbc-mono">({org.id})</span></> : (c.brain_organization_id ?? '—')}</dd></div>
                <div><dt>Mapping</dt><dd><Pill value={c.mapping_status} /></dd></div>
                <div><dt>Source organization</dt><dd>{c.source_organization ? <>{c.source_organization.name} <span className="dbc-mono">#{c.source_organization.value}</span></> : '—'}</dd></div>
                <div><dt>Mapped tables</dt><dd>{c.mapped_tables}</dd></div>
                <div><dt>Records</dt><dd>{c.record_count.toLocaleString()}</dd></div>
                <div><dt>Last successful sync</dt><dd>{formatDate(c.last_sync_at)}{c.last_sync_status && c.last_sync_status !== 'success' ? ` (${c.last_sync_status})` : ''}</dd></div>
              </dl>
              {c.mapping_status === 'needs_review' && <Notice tone="warn">The source schema changed. Refresh the schema and approve the mapping again before syncing.</Notice>}
              {mapped && (
                <label className="dbc-check">
                  <input type="checkbox" checked={c.sync_enabled} disabled={isBusy('schedule')} onChange={(e) => void schedule(c, e.target.checked)} />
                  <span>Sync automatically every hour</span>
                </label>
              )}
              <div className="dbc-actions">
                <button className="dbc-btn" onClick={() => void testIt(c)} disabled={!!busy}><Plug size={14} />{isBusy('test') ? 'Testing…' : 'Test Connection'}</button>
                <button className="dbc-btn" onClick={() => setView({ kind: 'wizard', connection: c, step: 0 })}><ListChecks size={14} />Configure Mapping</button>
                <button className="dbc-btn" onClick={() => setView({ kind: 'wizard', connection: c, step: 6 })} disabled={c.mapping_status === 'none'}><Eye size={14} />Preview Data</button>
                <button className="dbc-btn" data-variant="primary" onClick={() => void syncIt(c)} disabled={!mapped || !!busy}><RefreshCw size={14} />{isBusy('sync') ? 'Starting…' : 'Sync Now'}</button>
                <button className="dbc-btn" onClick={() => setView({ kind: 'history', connection: c })}><History size={14} />View History</button>
                <button className="dbc-btn" onClick={() => setView({ kind: 'form', connection: c })}><Pencil size={14} />Edit</button>
                <button className="dbc-btn" data-variant="danger" onClick={() => setConfirm(c)} disabled={!!busy}><Unplug size={14} />Disconnect</button>
              </div>
            </article>
          );
        })}
      </div>
      {confirm && (
        <ConfirmDialog
          title={`Disconnect ${confirm.name}?`} confirmLabel="Disconnect" busy={busy === `${confirm.id}:disconnect`}
          body={<p>Stored credentials and the mapping will be removed and syncing will stop. Data already imported into the Brain stays.</p>}
          onCancel={() => setConfirm(null)} onConfirm={() => void disconnect(confirm)}
        />
      )}
    </div>
  );
}
