import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, BarChart3, BookOpen, Briefcase, Building2, CalendarDays, CheckCircle2, CircleSlash, Cloud, Code2,
  Database, FileUp, FolderOpen, FolderTree, GitBranch, Globe, HardDrive, KeyRound, Landmark, Layers, Lock, Mail,
  MessagesSquare, Newspaper, Plug, Search, Server, ShieldCheck, Sparkles, Users, Webhook,
} from 'lucide-react';
import { dbConnectorApi } from '../../../api/dbConnector';
import { googleDriveApi, type DriveState } from '../../../api/googleDrive';
import { microsoftApi, type MsConnection, type MsService, type MsState } from '../../../api/microsoft';
import { googleWorkspaceApi } from '../../../api/googleWorkspace';
import { slackApi } from '../../../api/slack';
import { restConnectorApi } from '../../../api/restConnector';
import { storageConnectorsApi } from '../../../api/storageConnectors';
import { atlassianApi, notionApi } from '../../../api/atlassianNotion';
import { crmApi, type CrmServiceId } from '../../../api/crm';
import { enterpriseSystemsApi, type EnterpriseService } from '../../../api/enterpriseSystems';
import { hrIdentityApi, type HrIdentityService } from '../../../api/hrIdentity';
import { analyticsConnectorsApi } from '../../../api/analyticsConnectors';
import { clgApi } from '../../../api/catalogLineageGithub';
import { externalIntelApi, type ExternalIntelService } from '../../../api/externalIntel';
import type { DbConnection, DriverInfo } from '../../../api/dbConnector';
import { useToast } from '../../Toast';
import { CATALOG, CATEGORIES, countByCategory, filterCatalog, type CatalogItem, type CatalogOpen, type CategoryId } from './catalog';
import { errorInfo, formatDate, type ErrorInfo } from './helpers';
import { ErrorBanner, Pill } from './parts';
import { scopeSummary } from './msScope';
import { tilt } from './tilt';
import './ConnectorHub.css';

const FAILED = ['failed', 'credentials_invalid', 'unreachable'];
const ACTIVE_SYNC = ['running', 'queued', 'pending'];

export interface HubSourceSummary {
  id: string;
  catalogId: CatalogOpen;
  title: string;
  subtitle: string;
  status: string;
  account: string;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  syncMode: string;
  recordCount: number | null;
}

/** Metrics derived only from what the backend returned. */
export function summarize(
  list: DbConnection[],
  drive: DriveState['connection'] = null,
  ms: MsConnection[] = [],
  extra: HubSourceSummary[] = [],
) {
  const times = [
    ...list.map((c) => c.last_sync_at),
    drive?.last_sync_at,
    ...ms.map((m) => m.last_sync_at),
    ...extra.map((e) => e.lastSyncAt),
  ].filter(Boolean) as string[];
  const d = drive;
  const extraConnected = extra.filter((e) => e.status === 'connected' || e.status === 'syncing').length;
  const extraActive = extra.filter((e) => e.status === 'syncing' || (e.lastSyncStatus ? ACTIVE_SYNC.includes(e.lastSyncStatus) : false)).length;
  const extraFailed = extra.filter((e) => FAILED.includes(e.status) || e.status === 'reauthorize' || e.status === 'error').length;
  const extraRecords = extra.reduce((n, e) => n + (e.recordCount ?? 0), 0);

  return {
    connected: list.filter((c) => c.status === 'connected').length + (d && d.status === 'connected' ? 1 : 0) + ms.filter((m) => m.status === 'connected' || m.status === 'syncing').length + extraConnected,
    active: list.filter((c) => c.last_sync_status && ACTIVE_SYNC.includes(c.last_sync_status)).length + (d?.last_sync_status === 'running' ? 1 : 0) + ms.filter((m) => m.status === 'syncing' || m.last_sync_status === 'running').length + extraActive,
    failed: list.filter((c) => FAILED.includes(c.status)).length + (d?.status === 'reauthorize' ? 1 : 0) + ms.filter((m) => m.status === 'reauthorize' || m.status === 'error').length + extraFailed,
    records: list.reduce((n, c) => n + (c.record_count || 0), 0) + (d?.record_count ?? 0) + ms.reduce((n, m) => n + (m.record_count ?? 0), 0) + extraRecords,
    lastSync: times.length ? [...times].sort().slice(-1)[0] : null,
  };
}

const PIPE_NOTE = 'Connector rows enter the existing ingestion pipeline as dataset records and are read by the existing organization intelligence. They are never written into any graph directly, and there is no identity-resolution step yet.';

const GOVERNANCE: Array<[string, string, boolean]> = [
  ['Tenant isolation', 'Every request is scoped to your organization by the verified login token.', true],
  ['Encrypted credentials', 'Passwords, API keys and OAuth sign-in tokens are encrypted at rest and never shown again.', true],
  ['Read-only access', 'Databases run SELECT only; cloud, SaaS, warehouse and external sources use read-only access.', true],
  ['Network protection', 'Internal, loopback and metadata addresses are blocked by NetworkGuard.', true],
  ['Approval & scope control', 'Databases import nothing until mapping approval; other connectors read only the scope you choose.', true],
  ['Permission', 'Requires the settings.manage permission.', true],
  ['Retention, data classification, audit history', 'Not available yet.', false],
];

const MS_SERVICES: readonly MsService[] = ['sharepoint', 'outlook', 'onedrive', 'teams'];
const MS_LABEL: Record<MsService, string> = { sharepoint: 'SharePoint', outlook: 'Outlook', onedrive: 'OneDrive', teams: 'Microsoft Teams' };
const CRM_SERVICES: readonly CrmServiceId[] = ['salesforce', 'hubspot', 'zohocrm'];
const CRM_LABEL: Record<CrmServiceId, string> = { salesforce: 'Salesforce', hubspot: 'HubSpot', zohocrm: 'Zoho CRM' };
const ESYS_SERVICES: readonly EnterpriseService[] = ['sap', 'odoo', 'servicenow'];
const ESYS_LABEL: Record<EnterpriseService, string> = { sap: 'SAP', odoo: 'Odoo', servicenow: 'ServiceNow' };
const HR_SERVICES: readonly HrIdentityService[] = ['workday', 'darwinbox', 'okta', 'entra'];
const HR_LABEL: Record<HrIdentityService, string> = { workday: 'Workday', darwinbox: 'Darwinbox', okta: 'Okta', entra: 'Microsoft Entra ID' };
const EXT_SERVICES: readonly ExternalIntelService[] = ['gsearch', 'gnews', 'worldbank', 'datagovin', 'mca', 'rbi', 'sebi'];
const EXT_LABEL: Record<ExternalIntelService, string> = { gsearch: 'Google Search', gnews: 'Google News', worldbank: 'World Bank', datagovin: 'data.gov.in', mca: 'MCA (data.gov.in)', rbi: 'RBI', sebi: 'SEBI' };

function iconFor(id: string) {
  switch (id) {
    case 'file': return FileUp;
    case 'gdrive': case 'onedrive': return FolderOpen;
    case 'sharepoint': return Building2;
    case 's3': return Cloud;
    case 'localfs': return HardDrive;
    case 'notion': case 'confluence': return BookOpen;
    case 'outlook': case 'gmail': return Mail;
    case 'gcalendar': return CalendarDays;
    case 'teams': case 'slack': return MessagesSquare;
    case 'rest': return Webhook;
    case 'salesforce': case 'hubspot': case 'zohocrm': return Briefcase;
    case 'sap': case 'odoo': case 'servicenow': return Server;
    case 'workday': case 'darwinbox': return Users;
    case 'okta': case 'entra': return KeyRound;
    case 'jira': return Layers;
    case 'github': return Code2;
    case 'snowflake': case 'bigquery': return Database;
    case 'powerbi': case 'tableau': return BarChart3;
    case 'catalog': return FolderTree;
    case 'lineage': return GitBranch;
    case 'gsearch': return Search;
    case 'gnews': return Newspaper;
    case 'worldbank': case 'datagovin': return Globe;
    case 'mca': case 'rbi': case 'sebi': return Landmark;
    default: return Database;
  }
}

export default function ConnectorHub({ onOpen }: { onOpen: (target: CatalogOpen) => void }) {
  const { showToast } = useToast();
  const [conns, setConns] = useState<DbConnection[] | null>(null);
  const [drivers, setDrivers] = useState<DriverInfo[]>([]);
  const [drive, setDrive] = useState<DriveState | null>(null);
  const [msState, setMsState] = useState<MsState | null>(null);
  const [msFailed, setMsFailed] = useState(false);
  const [extraSources, setExtraSources] = useState<HubSourceSummary[]>([]);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<CategoryId | 'all'>('all');
  const [busy, setBusy] = useState<string | null>(null);

  const loadExtras = useCallback(async () => {
    const items: HubSourceSummary[] = [];
    const results = await Promise.allSettled([
      googleWorkspaceApi.state(),
      slackApi.state(),
      restConnectorApi.list(),
      storageConnectorsApi.list(),
      notionApi.state(),
      atlassianApi.state(),
      crmApi.state(),
      ...ESYS_SERVICES.map((s) => enterpriseSystemsApi.list(s)),
      hrIdentityApi.state(),
      analyticsConnectorsApi.summary(),
      clgApi.list(),
      ...EXT_SERVICES.map((s) => externalIntelApi.state(s)),
    ]);

    const val = <T,>(idx: number): T | null => (results[idx]?.status === 'fulfilled' ? (results[idx] as PromiseFulfilledResult<T>).value : null);

    const gws = val<Awaited<ReturnType<typeof googleWorkspaceApi.state>>>(0);
    if (gws?.services?.gmail) {
      const c = gws.services.gmail;
      items.push({ id: `gws-gmail-${c.id}`, catalogId: 'gmail', title: 'Gmail', subtitle: c.account_email ?? 'Connected', status: c.status, account: c.account_email ?? c.account_name ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }
    if (gws?.services?.calendar) {
      const c = gws.services.calendar;
      items.push({ id: `gws-cal-${c.id}`, catalogId: 'gcalendar', title: 'Google Calendar', subtitle: c.account_email ?? 'Connected', status: c.status, account: c.account_email ?? c.account_name ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }

    const sl = val<Awaited<ReturnType<typeof slackApi.state>>>(1);
    if (sl?.connection) {
      const c = sl.connection;
      items.push({ id: `slack-${c.id}`, catalogId: 'slack', title: 'Slack', subtitle: c.account_name ?? 'Workspace', status: c.status, account: c.account_name ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }

    const rest = val<Awaited<ReturnType<typeof restConnectorApi.list>>>(2);
    for (const c of rest?.connections ?? []) {
      items.push({ id: `rest-${c.id}`, catalogId: 'rest', title: c.name, subtitle: c.base_url, status: c.status, account: 'REST API', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: c.webhook_enabled ? 'Webhook + Pull' : 'Manual', recordCount: c.record_count });
    }

    const storage = val<Awaited<ReturnType<typeof storageConnectorsApi.list>>>(3);
    for (const c of storage?.connections ?? []) {
      items.push({ id: `storage-${c.id}`, catalogId: c.service, title: c.name, subtitle: c.service === 's3' ? 'Amazon S3' : 'Local File System', status: c.status, account: c.service, lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }

    const notion = val<Awaited<ReturnType<typeof notionApi.state>>>(4);
    if (notion?.connection) {
      const c = notion.connection;
      items.push({ id: `notion-${c.id}`, catalogId: 'notion', title: 'Notion', subtitle: c.workspace_name ?? 'Workspace', status: c.status, account: c.account_name ?? c.workspace_name ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }

    const atlassian = val<Awaited<ReturnType<typeof atlassianApi.state>>>(5);
    if (atlassian?.services?.confluence) {
      const c = atlassian.services.confluence;
      items.push({ id: `conf-${c.id}`, catalogId: 'confluence', title: 'Confluence', subtitle: c.site_url ?? 'Cloud', status: c.status, account: c.account_email ?? c.account_name ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }
    if (atlassian?.services?.jira) {
      const c = atlassian.services.jira;
      items.push({ id: `jira-${c.id}`, catalogId: 'jira', title: 'Jira', subtitle: c.site_url ?? 'Cloud', status: c.status, account: c.account_email ?? c.account_name ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }

    const crm = val<Awaited<ReturnType<typeof crmApi.state>>>(6);
    for (const s of CRM_SERVICES) {
      const c = crm?.services?.[s]?.connection;
      if (c) items.push({ id: `crm-${s}-${c.id}`, catalogId: s, title: CRM_LABEL[s], subtitle: c.instance_url ?? 'Connected', status: c.status, account: c.account_email ?? c.account_name ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }

    ESYS_SERVICES.forEach((s, idx) => {
      const res = val<Awaited<ReturnType<typeof enterpriseSystemsApi.list>>>(7 + idx);
      for (const c of res?.connections ?? []) {
        items.push({ id: `esys-${s}-${c.id}`, catalogId: s, title: c.name, subtitle: `${ESYS_LABEL[s]} · ${c.base_url}`, status: c.status, account: c.username ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
      }
    });

    const hr = val<Awaited<ReturnType<typeof hrIdentityApi.state>>>(10);
    for (const s of HR_SERVICES) {
      const c = hr?.services?.[s];
      if (c) items.push({ id: `hr-${s}-${c.id}`, catalogId: s, title: HR_LABEL[s], subtitle: c.base_url ?? 'Connected', status: c.status, account: c.account_name ?? c.username_or_key ?? '—', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }

    const analytics = val<Awaited<ReturnType<typeof analyticsConnectorsApi.summary>>>(11);
    for (const c of analytics?.connections ?? []) {
      items.push({ id: `an-${c.service}-${c.id}`, catalogId: c.service, title: c.name, subtitle: `${c.service} · ${c.account_or_url}`, status: c.status, account: c.auth_type, lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
    }

    const clg = val<Awaited<ReturnType<typeof clgApi.list>>>(12);
    for (const c of clg?.connections ?? []) {
      const catId: CatalogOpen = c.service === 'github' ? 'github' : (c.service === 'dbt' || c.service === 'openlineage') ? 'lineage' : 'catalog';
      items.push({ id: `clg-${c.id}`, catalogId: catId, title: c.name, subtitle: c.service, status: c.status, account: c.base_url ?? 'Webhook', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: c.webhook_enabled ? 'Webhook + Pull' : 'Manual', recordCount: c.record_count });
    }

    EXT_SERVICES.forEach((s, idx) => {
      const st = val<Awaited<ReturnType<typeof externalIntelApi.state>>>(13 + idx);
      if (st?.connection) {
        const c = st.connection;
        items.push({ id: `ext-${s}-${c.id}`, catalogId: s, title: EXT_LABEL[s], subtitle: 'External intelligence', status: c.status, account: 'Watch-topics', lastSyncAt: c.last_sync_at, lastSyncStatus: c.last_sync_status, syncMode: 'Manual', recordCount: c.record_count });
      }
    });

    setExtraSources(items);
  }, []);

  const load = useCallback(async () => {
    try { setConns((await dbConnectorApi.list()).connections ?? []); setError(null); } catch (e) { setError(errorInfo(e)); setConns([]); }
  }, []);
  useEffect(() => {
    void load();
    googleDriveApi.state().then(setDrive).catch(() => setDrive(null));
    microsoftApi.state().then((s) => { setMsState(s); setMsFailed(false); }).catch(() => { setMsState(null); setMsFailed(true); });
    dbConnectorApi.drivers().then((r) => setDrivers(r.drivers ?? [])).catch(() => setDrivers([]));
    void loadExtras();
  }, [load, loadExtras]);

  const msConns = useMemo(() => MS_SERVICES.flatMap((s) => (msState?.services?.[s] ? [msState.services[s] as MsConnection] : [])), [msState]);
  const sum = useMemo(() => summarize(conns ?? [], drive?.connection ?? null, msConns, extraSources), [conns, drive, msConns, extraSources]);
  const visible = useMemo(() => {
    const list = filterCatalog(CATALOG, query, type, 'all');
    return [...list.filter((i) => i.status === 'implemented'), ...list.filter((i) => i.status !== 'implemented')];
  }, [query, type]);
  const typeCounts = useMemo(() => countByCategory(CATALOG), []);
  const isMs = (id: string): id is MsService => (MS_SERVICES as readonly string[]).includes(id);
  const countFor = (i: CatalogItem) => {
    if (i.id === 'gdrive') return drive?.connection ? 1 : 0;
    if (isMs(i.id)) return msState?.services?.[i.id] ? 1 : 0;
    if (i.driver) return (conns ?? []).filter((c) => c.driver === i.driver).length;
    return extraSources.filter((e) => e.catalogId === i.id).length;
  };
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
            <label className="hub-type"><span>Connector type</span>
              <select aria-label="Connector type" value={type} onChange={(e) => setType(e.target.value as CategoryId | 'all')}>
                <option value="all">All types ({CATALOG.length})</option>
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label} ({typeCounts[c.id].total})</option>)}
              </select>
            </label>
            <label className="hub-search"><Search size={15} aria-hidden /><input type="search" placeholder="Search connectors" aria-label="Search connectors" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <button type="button" className="dbc-btn" onClick={() => document.getElementById('hub-sources')?.scrollIntoView({ behavior: 'smooth' })}>Connected sources</button>
            <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={() => onOpen('database')}><Plug size={14} />Add connector</button>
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
            <button type="button" className="dbc-btn" onClick={() => { setQuery(''); setType('all'); }}>Clear filters</button></div>
        ) : (
          <div className="hub-grid">
            {visible.map((i, idx) => {
              const d = drivers.find((x) => x.driver === i.driver);
              const unavailable = i.status === 'implemented' && !!i.driver && !!d && !d.available;
              const n = countFor(i);
              const Icon = iconFor(i.id);
              return (
                <article key={i.id} className="hub-card" data-status={i.status} aria-label={i.name} style={{ ['--i' as string]: Math.min(idx, 12) }} {...tilt}>
                  <div className="hub-card-top">
                    <span className="hub-logo" aria-hidden>{i.status === 'implemented' ? <Icon size={20} /> : i.name.slice(0, 2).toUpperCase()}</span>
                    <span className="hub-badge-row">{i.priority && <span className="hub-prio" title="Delivery priority">{i.priority}</span>}<span className="hub-badge" data-kind={i.status}>{i.status === 'implemented' ? 'Available' : 'Coming soon'}</span></span>
                  </div>
                  <h3>{i.name}</h3>
                  <p>{i.description}</p>
                  {i.capabilities.length > 0 && <div className="hub-caps">{i.capabilities.map((c) => <em key={c}>{c}</em>)}</div>}
                  <div className="hub-card-foot">
                    {i.status === 'planned' ? <button type="button" className="dbc-btn" disabled>Coming soon</button>
                      : unavailable ? <button type="button" className="dbc-btn" disabled title={d?.unavailable_reason ?? ''}>Unavailable</button>
                      : <button type="button" className="dbc-btn" data-variant="primary" onClick={() => onOpen(i.opens ?? 'database')}>{n > 0 ? 'Configure' : 'Connect'}<ArrowRight size={14} /></button>}
                    {i.id === 'gdrive' && drive && <span className="hub-count">{driveNote}</span>}
                    {isMs(i.id) && <span className="hub-count">{msNote(i.id)}</span>}
                    {i.driver && !loading && <span className="hub-count">{n > 0 ? `${n} connected` : 'Not connected'}</span>}
                    {!i.driver && i.id !== 'gdrive' && !isMs(i.id) && i.id !== 'file' && !loading && n > 0 && <span className="hub-count">{n} connected</span>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section id="hub-sources" aria-labelledby="hub-src-h">
        <div className="hub-section-head"><h2 id="hub-src-h">Connected sources</h2>
          <button type="button" className="dbc-btn" onClick={() => onOpen('database')}>Manage all</button></div>
        {loading && <div className="dbc-skeleton" style={{ minHeight: 90 }} />}
        {conns?.length === 0 && !drive?.connection && msConns.length === 0 && extraSources.length === 0 && <div className="hub-empty"><Database size={22} aria-hidden /><p>{error || msFailed ? 'Connected sources could not be loaded.' : 'No sources connected yet. Pick a connector above to get started.'}</p></div>}
        <div className="hub-sources">
          {drive?.connection && (
            <div className="hub-source">
              <div><strong>Google Drive</strong><small>{drive.connection.folder_name ?? 'No folder chosen'}</small></div>
              <div><small>Status</small><Pill value={drive.connection.status} /></div>
              <div><small>Account</small><span>{drive.connection.account_email ?? '—'}</span></div>
              <div><small>Last sync</small><span>{formatDate(drive.connection.last_sync_at)}</span></div>
              <div><small>Sync mode</small><span>Manual</span></div>
              <div><small>Records</small><span>{drive.connection.record_count.toLocaleString()}</span></div>
              <div className="hub-source-actions"><button type="button" className="dbc-btn" onClick={() => onOpen('drive')}>Configure</button></div>
            </div>
          )}
          {msConns.map((m) => (
            <div key={m.id} className="hub-source">
              <div><strong>{MS_LABEL[m.service]}</strong><small>{scopeSummary(m.service, m) ?? 'No scope chosen'}</small></div>
              <div><small>Status</small><Pill value={m.status} /></div>
              <div><small>Account</small><span>{m.account_email ?? m.account_name ?? '—'}</span></div>
              <div><small>Last sync</small><span>{formatDate(m.last_sync_at)}</span></div>
              <div><small>Sync mode</small><span>Manual</span></div>
              <div><small>Records</small><span>{m.record_count === null ? '—' : m.record_count.toLocaleString()}</span></div>
              <div className="hub-source-actions"><button type="button" className="dbc-btn" onClick={() => onOpen(m.service)}>Configure</button></div>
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
                <button type="button" className="dbc-btn" onClick={() => onOpen('database')}>Configure</button>
                <button type="button" className="dbc-btn" data-variant="primary" disabled={c.mapping_status !== 'approved' || busy === c.id} onClick={() => void syncNow(c)}>{busy === c.id ? 'Starting…' : 'Sync now'}</button>
              </div>
            </div>
          ))}
          {extraSources.map((s) => (
            <div key={s.id} className="hub-source">
              <div><strong>{s.title}</strong><small>{s.subtitle}</small></div>
              <div><small>Status</small><Pill value={s.status} /></div>
              <div><small>Account</small><span>{s.account}</span></div>
              <div><small>Last sync</small><span>{formatDate(s.lastSyncAt)}</span></div>
              <div><small>Sync mode</small><span>{s.syncMode}</span></div>
              <div><small>Records</small><span>{s.recordCount === null ? '—' : s.recordCount.toLocaleString()}</span></div>
              <div className="hub-source-actions"><button type="button" className="dbc-btn" onClick={() => onOpen(s.catalogId)}>Configure</button></div>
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
