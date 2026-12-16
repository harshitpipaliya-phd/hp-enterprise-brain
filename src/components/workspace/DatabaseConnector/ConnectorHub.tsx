import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Building2, CheckCircle2, CircleSlash, Database, FileUp, FolderOpen, Lock, Mail, Plug, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { dbConnectorApi } from '../../../api/dbConnector';
import { googleDriveApi, type DriveState } from '../../../api/googleDrive';
import { microsoftApi, type MsConnection, type MsService, type MsState } from '../../../api/microsoft';
import type { DbConnection, DriverInfo } from '../../../api/dbConnector';
import { useToast } from '../../Toast';
import { CATALOG, COMING_SOON, filterCatalog, type CatalogItem, type CatalogOpen } from './catalog';
import { errorInfo, formatDate, type ErrorInfo } from './helpers';
import { ErrorBanner, Pill } from './parts';
import { scopeSummary } from './msScope';
import { tilt } from './tilt';
import './ConnectorHub.css';

const FAILED = ['failed', 'credentials_invalid', 'unreachable'];
const ACTIVE_SYNC = ['running', 'queued', 'pending'];

/** Metrics derived only from what the backend returned. */
export function summarize(list: DbConnection[], drive: DriveState['connection'] = null, ms: MsConnection[] = []) {
  const times = [...list.map((c) => c.last_sync_at), drive?.last_sync_at, ...ms.map((m) => m.last_sync_at)].filter(Boolean) as string[];
  const d = drive;
  return {
    connected: list.filter((c) => c.status === 'connected').length + (d && d.status === 'connected' ? 1 : 0) + ms.filter((m) => m.status === 'connected' || m.status === 'syncing').length,
    active: list.filter((c) => c.last_sync_status && ACTIVE_SYNC.includes(c.last_sync_status)).length + (d?.last_sync_status === 'running' ? 1 : 0) + ms.filter((m) => m.status === 'syncing' || m.last_sync_status === 'running').length,
    failed: list.filter((c) => FAILED.includes(c.status)).length + (d?.status === 'reauthorize' ? 1 : 0) + ms.filter((m) => m.status === 'reauthorize' || m.status === 'error').length,
    records: list.reduce((n, c) => n + (c.record_count || 0), 0) + (d?.record_count ?? 0) + ms.reduce((n, m) => n + (m.record_count ?? 0), 0),
    lastSync: times.length ? [...times].sort().slice(-1)[0] : null,
  };
}

const PIPE_NOTE = 'Connector rows enter the existing ingestion pipeline as dataset records and are read by the existing organization intelligence. They are never written into any graph directly, and there is no identity-resolution step yet.';

const GOVERNANCE: Array<[string, string, boolean]> = [
  ['Tenant isolation', 'Every request is scoped to your organization by the verified login token.', true],
  ['Encrypted credentials', 'Passwords and Google or Microsoft sign-in tokens are encrypted at rest and never shown again.', true],
  ['Read-only access', 'Databases run SELECT only; Google Drive, SharePoint and Outlook use read-only access.', true],
  ['Network protection', 'Internal and metadata database addresses are blocked.', true],
  ['Approval before sync', 'Databases import nothing until you approve the organization mapping; Drive, SharePoint and Outlook read only the scope you choose.', true],
  ['Permission', 'Requires the settings.manage permission.', true],
  ['Retention, data classification, audit history', 'Not available yet.', false],
];

export default function ConnectorHub({ onOpen }: { onOpen: (target: CatalogOpen) => void }) {
  const { showToast } = useToast();
  const [conns, setConns] = useState<DbConnection[] | null>(null);
  const [drivers, setDrivers] = useState<DriverInfo[]>([]);
  const [drive, setDrive] = useState<DriveState | null>(null);
  const [msState, setMsState] = useState<MsState | null>(null);
  const [msFailed, setMsFailed] = useState(false);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setConns((await dbConnectorApi.list()).connections ?? []); setError(null); } catch (e) { setError(errorInfo(e)); setConns([]); }
  }, []);
  useEffect(() => {
    void load();
    googleDriveApi.state().then(setDrive).catch(() => setDrive(null));
    microsoftApi.state().then((s) => { setMsState(s); setMsFailed(false); }).catch(() => { setMsState(null); setMsFailed(true); });
    dbConnectorApi.drivers().then((r) => setDrivers(r.drivers ?? [])).catch(() => setDrivers([]));
  }, [load]);

  const msConns = useMemo(() => (['sharepoint', 'outlook'] as MsService[]).flatMap((s) => (msState?.services?.[s] ? [msState.services[s] as MsConnection] : [])), [msState]);
  const sum = useMemo(() => summarize(conns ?? [], drive?.connection ?? null, msConns), [conns, drive, msConns]);
  // Available connectors first so a row never mixes tall working cards with compact planned ones.
  const visible = useMemo(() => {
    const list = filterCatalog(CATALOG, query, 'all', 'all');
    return [...list.filter((i) => i.status === 'implemented'), ...list.filter((i) => i.status !== 'implemented')];
  }, [query]);
  const isMs = (id: string): id is MsService => id === 'sharepoint' || id === 'outlook';
  const countFor = (i: CatalogItem) => (i.id === 'gdrive' ? (drive?.connection ? 1 : 0) : isMs(i.id) ? (msState?.services?.[i.id] ? 1 : 0) : (conns ?? []).filter((c) => c.driver === i.driver).length);
  const msNote = (id: MsService) => (msFailed ? 'Status unavailable' : !msState ? 'Checking…' : !msState.ready ? 'Update needed' : !msState.configured ? 'Setup needed' : msState.services?.[id] ? 'Connected' : 'Not connected');
  const driveNote = drive && !drive.configured ? 'Setup needed' : drive?.connection ? 'Connected' : 'Not connected';

  const syncNow = async (c: DbConnection) => {
    setBusy(c.id);
    try { await dbConnectorApi.sync(c.id); showToast('info', `Sync started for ${c.name}.`); await load(); }
    catch (e) { setError(errorInfo(e)); } finally { setBusy(null); }
  };

  const loading = conns === null;
  const unknownEarly = loading || msFailed || msState === null || (!!error && (conns?.length ?? 0) === 0);
  const unknown = unknownEarly; // never show 0 for data we failed to load
  const metrics: Array<[string, string, string?]> = [
    ['Connected sources', unknown ? '—' : String(sum.connected)],
    ['Active syncs', unknown ? '—' : String(sum.active)],
    ['Failed connections', unknown ? '—' : String(sum.failed)],
    ['Indexed records', unknown ? '—' : sum.records.toLocaleString()],
    ['Last synchronization', unknown ? '—' : formatDate(sum.lastSync)],
  ];
  const pipeline: Array<[string, string]> = [
    ['Source systems', unknown ? '—' : `${sum.connected} connected`],
    ['EB Connect', 'Read-only, tenant-scoped'],
    ['Extraction', sum.active ? `${sum.active} syncing` : sum.lastSync ? 'Last run finished' : 'No runs yet'],
    ['Normalisation', 'Typed column mapping'],
    ['Organization scoping', 'One source org only'],
    ['Provenance', 'Source tag on every row'],
    ['EB Intelligence', unknown ? '—' : `${sum.records.toLocaleString()} records`],
  ];

  return (
    <div className="hub">
      <header className="hub-head">
        <div className="hub-head-copy">
          <span className="hub-eyebrow"><ShieldCheck size={13} aria-hidden /> Secure · Read-only · Tenant-isolated</span>
          <h1>Enterprise Connect</h1>
          <p>Connect your organisation&apos;s knowledge, applications and data to power Enterprise Intelligence.</p>
          <div className="hub-head-actions">
            <label className="hub-search"><Search size={15} aria-hidden /><input type="search" placeholder="Search connectors" aria-label="Search connectors" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <button className="dbc-btn" onClick={() => document.getElementById('hub-sources')?.scrollIntoView({ behavior: 'smooth' })}>Connected sources</button>
            <button className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => onOpen('database')}><Plug size={14} />Add connector</button>
          </div>
          {!unknownEarly && <span className="hub-live"><i aria-hidden />{sum.connected} connected · {sum.records.toLocaleString()} records indexed</span>}
        </div>
        <div className="hub-orbit" aria-hidden>
          <span className="hub-core"><Plug size={22} /></span>
          <i className="hub-ring r1" /><i className="hub-ring r2" /><i className="hub-ring r3" />
          <span className="hub-sat s1"><Database size={15} /></span>
          <span className="hub-sat s2"><FolderOpen size={15} /></span>
          <span className="hub-sat s3"><FileUp size={15} /></span>
        </div>
      </header>

      <ErrorBanner error={error} />

      <section className="hub-metrics" aria-label="Overview">
        {metrics.map(([label, value, hint], i) => (
          <div key={label} className="hub-metric" style={{ ['--i' as string]: i }}>
            <span>{label}</span><strong>{value}</strong>{hint && <small>{hint}</small>}
          </div>
        ))}
      </section>

      <section aria-labelledby="hub-market">
        <div className="hub-section-head"><h2 id="hub-market">Connect a source</h2></div>
        {visible.length === 0 ? (
          <div className="hub-empty"><CircleSlash size={22} aria-hidden /><p>No connectors match your search.</p>
            <button className="dbc-btn" onClick={() => setQuery('')}>Clear filters</button></div>
        ) : (
          <div className="hub-grid">
            {visible.map((i, idx) => {
              const d = drivers.find((x) => x.driver === i.driver);
              const unavailable = i.status === 'implemented' && !!i.driver && !!d && !d.available;
              const n = i.driver || i.id === 'gdrive' || isMs(i.id) ? countFor(i) : 0;
              const Icon = i.id === 'file' ? FileUp : i.id === 'gdrive' ? FolderOpen : i.id === 'sharepoint' ? Building2 : i.id === 'outlook' ? Mail : Database;
              return (
                <article key={i.id} className="hub-card" data-status={i.status} aria-label={i.name} style={{ ['--i' as string]: Math.min(idx, 12) }} {...tilt}>
                  <div className="hub-card-top">
                    <span className="hub-logo" aria-hidden>{i.status === 'implemented' ? <Icon size={20} /> : i.name.slice(0, 2).toUpperCase()}</span>
                    <span className="hub-badge" data-kind={i.status}>{i.status === 'implemented' ? 'Available' : 'Planned'}</span>
                  </div>
                  <h3>{i.name}</h3>
                  <p>{i.description}</p>
                  {i.capabilities.length > 0 && <div className="hub-caps">{i.capabilities.map((c) => <em key={c}>{c}</em>)}</div>}
                  <div className="hub-card-foot">
                    {i.status === 'planned' ? <button className="dbc-btn" disabled>Not yet available</button>
                      : unavailable ? <button className="dbc-btn" disabled title={d?.unavailable_reason ?? ''}>Unavailable</button>
                      : <button className="dbc-btn" data-variant="primary" onClick={() => onOpen(i.opens ?? 'database')}>{n > 0 ? 'Configure' : 'Connect'}<ArrowRight size={14} /></button>}
                    {i.id === 'gdrive' && drive && <span className="hub-count">{driveNote}</span>}
                    {isMs(i.id) && <span className="hub-count">{msNote(i.id)}</span>}
                    {i.driver && !loading && <span className="hub-count">{n > 0 ? `${n} connected` : 'Not connected'}</span>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <p className="hub-soon">More coming soon: {COMING_SOON.join(', ')}.</p>
      </section>

      <section id="hub-sources" aria-labelledby="hub-src-h">
        <div className="hub-section-head"><h2 id="hub-src-h">Connected sources</h2>
          <button className="dbc-btn" onClick={() => onOpen('database')}>Manage all</button></div>
        {loading && <div className="dbc-skeleton" style={{ minHeight: 90 }} />}
        {conns?.length === 0 && !drive?.connection && msConns.length === 0 && <div className="hub-empty"><Database size={22} aria-hidden /><p>{error || msFailed ? 'Connected sources could not be loaded.' : 'No sources connected yet. Pick a database above to get started.'}</p></div>}
        <div className="hub-sources">
          {drive?.connection && (
            <div className="hub-source">
              <div><strong>Google Drive</strong><small>{drive.connection.folder_name ?? 'No folder chosen'}</small></div>
              <div><small>Status</small><Pill value={drive.connection.status} /></div>
              <div><small>Account</small><span>{drive.connection.account_email ?? '—'}</span></div>
              <div><small>Last sync</small><span>{formatDate(drive.connection.last_sync_at)}</span></div>
              <div><small>Sync mode</small><span>Manual</span></div>
              <div><small>Records</small><span>{drive.connection.record_count.toLocaleString()}</span></div>
              <div className="hub-source-actions"><button className="dbc-btn" onClick={() => onOpen('drive')}>Configure</button></div>
            </div>
          )}
          {msConns.map((m) => (
            <div key={m.id} className="hub-source">
              <div><strong>{m.service === 'outlook' ? 'Outlook' : 'SharePoint'}</strong><small>{scopeSummary(m.service, m) ?? 'No scope chosen'}</small></div>
              <div><small>Status</small><Pill value={m.status} /></div>
              <div><small>Account</small><span>{m.account_email ?? m.account_name ?? '—'}</span></div>
              <div><small>Last sync</small><span>{formatDate(m.last_sync_at)}</span></div>
              <div><small>Sync mode</small><span>Manual</span></div>
              <div><small>Records</small><span>{m.record_count === null ? '—' : m.record_count.toLocaleString()}</span></div>
              <div className="hub-source-actions"><button className="dbc-btn" onClick={() => onOpen(m.service)}>Configure</button></div>
            </div>
          ))}
          {conns?.map((c) => (
            <div key={c.id} className="hub-source">
              <div><strong>{c.name}</strong><small>{c.driver} · {c.host_label}</small></div>
              <div><small>Status</small><Pill value={c.status} /></div>
              <div><small>Account</small><span>{c.source_organization?.name ?? '—'}</span></div>
              <div><small>Last sync</small><span>{formatDate(c.last_sync_at)}</span></div>
              <div><small>Sync mode</small><span>{c.sync_enabled ? 'Hourly' : 'Manual'}</span></div>
              <div><small>Records</small><span>{c.record_count.toLocaleString()}</span></div>
              <div className="hub-source-actions">
                <button className="dbc-btn" onClick={() => onOpen('database')}>Configure</button>
                <button className="dbc-btn" data-variant="primary" disabled={c.mapping_status !== 'approved' || busy === c.id} onClick={() => void syncNow(c)}>{busy === c.id ? 'Starting…' : 'Sync now'}</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="hub-two" aria-label="Pipeline and governance">
        <div className="hub-panel">
          <h2><Sparkles size={16} aria-hidden /> From source to intelligence</h2>
          <ol className="hub-pipe">{pipeline.map(([t, s]) => <li key={t}><strong>{t}</strong><small>{s}</small></li>)}</ol>
          <p className="hub-note">{PIPE_NOTE}</p>
        </div>
        <div className="hub-panel">
          <h2><ShieldCheck size={16} aria-hidden /> Governance &amp; security</h2>
          <ul className="hub-gov">
            {GOVERNANCE.map(([t, s, ok]) => (
              <li key={t} data-ok={String(ok)}>{ok ? <CheckCircle2 size={15} aria-hidden /> : <Lock size={15} aria-hidden />}<span><strong>{t}</strong><small>{s}</small></span></li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
