import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Plus, RefreshCw, Save, Search, ShieldCheck, Sparkles, Trash2, Unplug, X } from 'lucide-react';
import { ApiError } from '../../../api/client';
import {
  externalIntelApi,
  type ExternalIntelConfig,
  type ExternalIntelService,
  type ExternalIntelState,
  type WorldBankIndicator,
} from '../../../api/externalIntel';
import { useToast } from '../../Toast';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import './DatabaseConnector.css';
import './GoogleDrive.css';
import './ExternalIntel.css';

const MAX_TOPICS = 20;
const POLL_MS = 3000;

interface ServiceSpec {
  service: ExternalIntelService;
  title: string;
  eyebrow: string;
  description: string;
  hostLabel: string;
  safetyNote: string;
  apiKeyLabel?: string;
  apiKeyHint?: string;
  topicsLabel: string;
  topicsHint: string;
  topicsRequired: boolean;
}

const SPECS: Record<ExternalIntelService, ServiceSpec> = {
  gsearch: {
    service: 'gsearch',
    title: 'Google Search',
    eyebrow: 'Read-only · Fixed Google Custom Search JSON API',
    description: 'Search public web sources for your watch topics using Google Programmable Search with a per-tenant daily query cap.',
    hostLabel: 'www.googleapis.com',
    safetyNote: 'Fixed host www.googleapis.com only. Enforces a per-tenant daily query cap and deduplicates by canonical https:// URL hash.',
    apiKeyLabel: 'Google API key',
    apiKeyHint: 'Stored encrypted with your server key and never shown again.',
    topicsLabel: 'Watch topics (max 20)',
    topicsHint: 'Each topic executes one read-only search query during manual sync.',
    topicsRequired: true,
  },
  gnews: {
    service: 'gnews',
    title: 'Google News',
    eyebrow: 'Read-only · Public RSS feed (LIBXML_NONET)',
    description: 'Track market, competitor, and regulatory headlines via Google News public RSS feeds for your watch topics.',
    hostLabel: 'news.google.com',
    safetyNote: 'Fixed host news.google.com only. XML is parsed safely with external network entities disabled and HTML stripped.',
    topicsLabel: 'Watch topics (max 20)',
    topicsHint: 'Topics to query in Google News RSS.',
    topicsRequired: true,
  },
  worldbank: {
    service: 'worldbank',
    title: 'World Bank Open Data',
    eyebrow: 'Read-only · Public JSON API v2 (no API key needed)',
    description: 'Ingest macroeconomic, trade, demographic, and governance time-series indicators from the World Bank Open Data API.',
    hostLabel: 'api.worldbank.org',
    safetyNote: 'Fixed host api.worldbank.org only. Read-only JSON queries with ETag/If-Modified-Since caching.',
    topicsLabel: 'Watch topics',
    topicsHint: 'Optional.',
    topicsRequired: false,
  },
  datagovin: {
    service: 'datagovin',
    title: 'data.gov.in',
    eyebrow: 'Read-only · Open Government Data Platform India',
    description: 'Query published datasets from data.gov.in by validated resource ID with optional filters and offset paging.',
    hostLabel: 'api.data.gov.in',
    safetyNote: 'Fixed host api.data.gov.in only. Resource IDs are strictly validated; API keys are encrypted at rest.',
    apiKeyLabel: 'data.gov.in API key',
    apiKeyHint: 'Personal/organizational API key from data.gov.in (write-only).',
    topicsLabel: 'Watch topics filter (optional, max 20)',
    topicsHint: 'If set, only records matching at least one watch topic are imported.',
    topicsRequired: false,
  },
  mca: {
    service: 'mca',
    title: 'MCA Company Master Data (via data.gov.in)',
    eyebrow: 'Read-only · data.gov.in MCA Dataset (NOT live MCA21 API)',
    description: 'Import Ministry of Corporate Affairs (MCA) Company Master Data published as open datasets on data.gov.in. Does not scrape mca.gov.in.',
    hostLabel: 'api.data.gov.in',
    safetyNote: 'MCA has no official public API; mca.gov.in is never scraped. Uses api.data.gov.in/resource/<id> only.',
    apiKeyLabel: 'data.gov.in API key',
    apiKeyHint: 'Uses your data.gov.in API key to query the MCA Company Master Data resource.',
    topicsLabel: 'Watch companies / CINs (optional, max 20)',
    topicsHint: 'Filter imported MCA records by company name, CIN prefix, or keyword.',
    topicsRequired: false,
  },
  rbi: {
    service: 'rbi',
    title: 'RBI',
    eyebrow: 'Read-only · Official RBI RSS Feeds (rbi.org.in)',
    description: 'Monitor Reserve Bank of India press releases, notifications, circulars, speeches, and publications from official RBI RSS feeds.',
    hostLabel: 'rbi.org.in',
    safetyNote: 'Allow-listed official rbi.org.in RSS URLs only. Parsed safely with LIBXML_NONET and ETag caching.',
    topicsLabel: 'Watch topics filter (optional, max 20)',
    topicsHint: 'Leave empty to ingest all items (up to 200), or add keywords to filter circulars.',
    topicsRequired: false,
  },
  sebi: {
    service: 'sebi',
    title: 'SEBI',
    eyebrow: 'Read-only · Official SEBI RSS Feeds (sebi.gov.in)',
    description: 'Monitor Securities and Exchange Board of India circulars and press updates from official SEBI RSS feeds.',
    hostLabel: 'sebi.gov.in',
    safetyNote: 'Allow-listed official sebi.gov.in RSS URLs only. Parsed safely with LIBXML_NONET and ETag caching.',
    topicsLabel: 'Watch topics filter (optional, max 20)',
    topicsHint: 'Leave empty to ingest all items (up to 200), or add keywords to filter regulatory updates.',
    topicsRequired: false,
  },
};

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

function parseFiltersText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (k && v) out[k] = v;
    }
  }
  return out;
}

function formatFiltersText(filters?: Record<string, string>): string {
  if (!filters) return '';
  return Object.entries(filters)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

export function ExternalIntelConnector({
  service,
  icon,
}: {
  service: ExternalIntelService;
  icon: ReactNode;
}) {
  const spec = SPECS[service];
  const { showToast } = useToast();

  const [state, setState] = useState<ExternalIntelState | null>(null);
  const [migration, setMigration] = useState(false);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [busy, setBusy] = useState<'save' | 'sync' | 'clear_key' | 'disconnect' | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  // Form fields
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [cx, setCx] = useState('');
  const [topics, setTopics] = useState<string[]>([]);
  const [topicDraft, setTopicDraft] = useState('');
  const [hl, setHl] = useState('en-IN');
  const [gl, setGl] = useState('IN');
  const [resourceId, setResourceId] = useState('');
  const [filtersText, setFiltersText] = useState('');
  const [limit, setLimit] = useState(50);

  // World Bank fields
  const [wbQuery, setWbQuery] = useState('');
  const [wbCatalog, setWbCatalog] = useState<WorldBankIndicator[]>([]);
  const [wbLoading, setWbLoading] = useState(false);
  const [wbIndicators, setWbIndicators] = useState<string[]>([]);
  const [wbCustomCode, setWbCustomCode] = useState('');
  const [wbCountries, setWbCountries] = useState('IND');
  const [wbYears, setWbYears] = useState(5);
  const [wbPerPage, setWbPerPage] = useState(50);

  // RSS feeds (RBI / SEBI)
  const [selectedFeeds, setSelectedFeeds] = useState<string[]>([]);

  const hydrated = useRef(false);
  const wasRunning = useRef(false);

  const hydrateFromState = useCallback((s: ExternalIntelState) => {
    const cfg = s.connection?.config ?? {};
    setCx(cfg.cx ?? '');
    setTopics(Array.isArray(cfg.topics) ? cfg.topics : []);
    setHl(cfg.hl ?? 'en-IN');
    setGl(cfg.gl ?? 'IN');
    setResourceId(cfg.resource_id ?? '');
    setFiltersText(formatFiltersText(cfg.filters));
    setLimit(cfg.limit ?? 50);
    setWbIndicators(Array.isArray(cfg.indicators) ? cfg.indicators : []);
    setWbCountries(Array.isArray(cfg.countries) && cfg.countries.length ? cfg.countries.join(', ') : 'IND');
    setWbYears(cfg.latest_years ?? 5);
    setWbPerPage(cfg.per_page ?? 50);
    setSelectedFeeds(
      Array.isArray(cfg.feeds) && cfg.feeds.length
        ? cfg.feeds
        : s.feeds && s.feeds.length > 0
          ? [s.feeds[0].key]
          : [],
    );
  }, []);

  const load = useCallback(
    async (forceHydrate = false) => {
      try {
        const s = await externalIntelApi.state(service);
        setState(s);
        setError(null);
        if (s.ready) setMigration(false);
        if (!hydrated.current || forceHydrate) {
          hydrateFromState(s);
          hydrated.current = true;
        }
      } catch (e) {
        const info = errorInfo(e);
        if (info.code === 'migration_pending') setMigration(true);
        else setError(info);
      }
    },
    [service, hydrateFromState],
  );

  useEffect(() => {
    hydrated.current = false;
    void load(true);
  }, [load]);

  // World Bank indicator search
  useEffect(() => {
    if (service !== 'worldbank') return;
    let active = true;
    setWbLoading(true);
    externalIntelApi
      .worldBankIndicators(wbQuery)
      .then((res) => {
        if (active) setWbCatalog(res.indicators ?? []);
      })
      .catch(() => {
        if (active) setWbCatalog([]);
      })
      .finally(() => {
        if (active) setWbLoading(false);
      });
    return () => {
      active = false;
    };
  }, [service, wbQuery]);

  const conn = state?.connection ?? null;
  const running = conn?.last_sync_status === 'running';

  useEffect(() => {
    if (running) {
      wasRunning.current = true;
      const timer = setInterval(() => void load(false), POLL_MS);
      return () => clearInterval(timer);
    }
    if (wasRunning.current && conn) {
      wasRunning.current = false;
      const ok = conn.last_sync_status === 'success';
      showToast(
        ok ? 'success' : 'error',
        ok ? `${spec.title} synced (${conn.record_count.toLocaleString()} items).` : conn.last_sync_message || 'Sync did not complete.',
      );
    }
  }, [running, conn, load, showToast, spec.title]);

  const addTopic = () => {
    const clean = topicDraft.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    if (topics.length >= MAX_TOPICS) return;
    if (!topics.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTopics((prev) => [...prev, clean]);
    }
    setTopicDraft('');
  };

  const removeTopic = (topic: string) => setTopics((prev) => prev.filter((t) => t !== topic));

  const toggleWbIndicator = (code: string) => {
    setWbIndicators((prev) =>
      prev.includes(code) ? prev.filter((x) => x !== code) : prev.length >= MAX_TOPICS ? prev : [...prev, code],
    );
  };

  const addCustomIndicator = () => {
    const clean = wbCustomCode.trim();
    if (!clean || wbIndicators.length >= MAX_TOPICS) return;
    if (!wbIndicators.includes(clean)) setWbIndicators((prev) => [...prev, clean]);
    setWbCustomCode('');
  };

  const toggleFeed = (key: string) => {
    setSelectedFeeds((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const buildConfig = (): ExternalIntelConfig => {
    switch (service) {
      case 'gsearch':
        return { cx: cx.trim(), topics };
      case 'gnews':
        return { topics, hl, gl };
      case 'worldbank':
        return {
          indicators: wbIndicators,
          countries: wbCountries
            .split(/[,\s;]+/)
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean),
          latest_years: wbYears,
          per_page: wbPerPage,
        };
      case 'datagovin':
      case 'mca':
        return {
          resource_id: resourceId.trim(),
          filters: parseFiltersText(filtersText),
          topics,
          limit,
        };
      case 'rbi':
      case 'sebi':
        return { feeds: selectedFeeds, topics };
    }
  };

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      const next = await externalIntelApi.saveConfig(service, {
        ...(apiKey.trim() ? { api_key: apiKey.trim() } : {}),
        config: buildConfig(),
      });
      setState(next);
      setApiKey('');
      hydrateFromState(next);
      showToast('success', `${spec.title} settings saved.`);
    } catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else setError(info);
    } finally {
      setBusy(null);
    }
  };

  const clearKey = async () => {
    setBusy('clear_key');
    setError(null);
    try {
      const next = await externalIntelApi.clearCredentials(service);
      setState(next);
      setApiKey('');
      showToast('success', 'API key removed.');
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const syncNow = async () => {
    setBusy('sync');
    setError(null);
    try {
      const next = await externalIntelApi.sync(service);
      setState(next);
      showToast('info', `${spec.title} sync started.`);
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setBusy('disconnect');
    setError(null);
    try {
      await externalIntelApi.disconnect(service);
      setConfirmDisconnect(false);
      setApiKey('');
      showToast('success', `${spec.title} disconnected.`);
      await load(true);
    } catch (e) {
      setError(errorInfo(e));
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <section className="gd-hero">
      <div className="gd-hero-copy">
        <span className="gd-eyebrow">
          <Lock size={12} aria-hidden /> {spec.eyebrow}
        </span>
        <h2>{spec.title}</h2>
        <p>{spec.description}</p>
        {conn && <Pill value={running ? 'syncing' : conn.status} />}
      </div>
      <div className="gd-art" data-running={String(running)} aria-hidden>
        <span className="gd-orb o1" />
        <span className="gd-orb o2" />
        <div className="gd-stack">
          <span className="gd-folder">{icon}</span>
        </div>
        <span className="gd-beam" />
        <span className="gd-shield">
          <ShieldCheck size={22} />
        </span>
        <span className="gd-beam b2" />
        <span className="gd-brain">
          <Sparkles size={24} />
        </span>
      </div>
    </section>
  );

  if (!state && !migration) {
    return (
      <div className="dbc gd">
        {header}
        <ErrorBanner error={error} />
        {error ? (
          <div>
            <button type="button" className="dbc-btn" onClick={() => void load(true)}>
              Try again
            </button>
          </div>
        ) : (
          <div className="dbc-skeleton" style={{ minHeight: 160 }} />
        )}
      </div>
    );
  }

  const ready = !!state?.ready && !migration;
  const quota = state?.daily_quota ?? conn?.daily_quota ?? null;
  const canSync = !!state?.configured && !running && !busy && (quota ? quota.remaining > 0 : true);

  return (
    <div className="dbc gd">
      {header}
      <ErrorBanner error={error} />

      {!ready && (
        <div className="gd-card">
          <h3>One-time update needed</h3>
          <p>
            External Intelligence connectors need a database table update before saving settings. Ask an administrator to run{' '}
            <code>php artisan migrate</code>, then reload this page.
          </p>
        </div>
      )}

      {ready && state && (
        <div className="gd-layout">
          <div className="gd-main">
            {service === 'mca' && (
              <Notice tone="info">
                <strong>MCA Company Master Data (via data.gov.in):</strong> MCA has no official public API, and <code>mca.gov.in</code> is never
                scraped. This connector queries published MCA datasets via <code>api.data.gov.in</code>.
              </Notice>
            )}

            {conn && (
              <div className="gd-card gd-live" data-running={String(running)} aria-live="polite">
                <div className="gd-stats">
                  <div className="gd-stat">
                    <small>Host</small>
                    <strong>{spec.hostLabel}</strong>
                  </div>
                  <div className="gd-stat">
                    <small>Source type</small>
                    <strong>{state.source_type}</strong>
                  </div>
                  <div className="gd-stat gd-big">
                    <small>Items indexed</small>
                    <strong>{conn.record_count.toLocaleString()}</strong>
                  </div>
                  <div className="gd-stat">
                    <small>Last sync</small>
                    <strong>{formatDate(conn.last_sync_at)}</strong>
                  </div>
                </div>
                {running && (
                  <div className="gd-progress" role="status" aria-label="Sync in progress">
                    <i />
                  </div>
                )}
                {conn.last_sync_message && (
                  <Notice tone={conn.last_sync_status === 'failed' ? 'crit' : 'info'}>{conn.last_sync_message}</Notice>
                )}
                <div className="dbc-actions">
                  <button
                    type="button"
                    className="dbc-btn dbc-btn-glow"
                    data-variant="primary"
                    onClick={() => void syncNow()}
                    disabled={!canSync}
                  >
                    <RefreshCw size={14} aria-hidden className={running ? 'gd-spin' : undefined} />
                    {running ? 'Syncing…' : 'Sync now'}
                  </button>
                  <button type="button" className="dbc-btn" data-variant="danger" onClick={() => setConfirmDisconnect(true)} disabled={!!busy}>
                    <Unplug size={14} aria-hidden /> Disconnect
                  </button>
                </div>
              </div>
            )}

            {quota && (
              <div className="exti-quota" aria-live="polite">
                <div className="exti-quota-head">
                  <strong>Daily Google Search query cap ({quota.date} UTC)</strong>
                  <span>
                    {quota.used} / {quota.cap} used ({quota.remaining} remaining)
                  </span>
                </div>
                <div className="dbc-bar" role="progressbar" aria-valuenow={quota.used} aria-valuemin={0} aria-valuemax={quota.cap}>
                  <div style={{ width: `${Math.min(100, Math.round((quota.used / Math.max(1, quota.cap)) * 100))}%` }} />
                </div>
              </div>
            )}

            <form
              className="gd-card"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
              aria-label={`${spec.title} configuration`}
              autoComplete="off"
            >
              <h3>Configuration &amp; scope</h3>

              {state.requires_api_key && spec.apiKeyLabel && (
                <div className="dbc-field">
                  <span>{spec.apiKeyLabel}</span>
                  <div className="exti-secret">
                    <input
                      type={showKey ? 'text' : 'password'}
                      aria-label={spec.apiKeyLabel}
                      autoComplete="new-password"
                      spellCheck={false}
                      placeholder={state.has_api_key ? 'Stored encrypted. Enter a new key to replace.' : 'Paste API key'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                    />
                    <button
                      type="button"
                      className="dbc-btn"
                      onClick={() => setShowKey((v) => !v)}
                      aria-label={showKey ? 'Hide API key' : 'Show API key'}
                      aria-pressed={showKey}
                    >
                      {showKey ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                    </button>
                    {state.has_api_key && (
                      <button type="button" className="dbc-btn" data-variant="danger" onClick={() => void clearKey()} disabled={!!busy}>
                        <Trash2 size={14} aria-hidden /> Remove key
                      </button>
                    )}
                  </div>
                  <small>{spec.apiKeyHint}</small>
                </div>
              )}

              {service === 'gsearch' && (
                <Field label="Search Engine ID (cx)" hint="From Google Programmable Search Engine control panel.">
                  <input type="text" value={cx} onChange={(e) => setCx(e.target.value)} placeholder="0123456789abcdef:ghijkl" />
                </Field>
              )}

              {service === 'gnews' && (
                <div className="exti-cols">
                  <Field label="Language (hl)">
                    <select value={hl} onChange={(e) => setHl(e.target.value)}>
                      <option value="en-IN">English (India) — en-IN</option>
                      <option value="en-US">English (US) — en-US</option>
                      <option value="en-GB">English (UK) — en-GB</option>
                    </select>
                  </Field>
                  <Field label="Country edition (gl)">
                    <select value={gl} onChange={(e) => setGl(e.target.value)}>
                      <option value="IN">India (IN)</option>
                      <option value="US">United States (US)</option>
                      <option value="GB">United Kingdom (GB)</option>
                    </select>
                  </Field>
                </div>
              )}

              {(service === 'datagovin' || service === 'mca') && (
                <>
                  <div className="exti-cols">
                    <Field
                      label="Resource ID"
                      hint={
                        service === 'mca'
                          ? 'UUID/ID of the MCA Company Master Data resource on data.gov.in.'
                          : 'UUID/ID from the data.gov.in dataset API URL.'
                      }
                    >
                      <input
                        type="text"
                        value={resourceId}
                        onChange={(e) => setResourceId(e.target.value)}
                        placeholder="e.g. 4dbe5667-7b6b-41d7-82af-211562424d9a"
                      />
                    </Field>
                    <Field label="Records per page (1–100)">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={limit}
                        onChange={(e) => setLimit(Math.max(1, Math.min(100, Number(e.target.value) || 50)))}
                      />
                    </Field>
                  </div>
                  <Field label="API filters (optional, one key=value per line)" hint="Passed safely as filters[key]=value.">
                    <textarea
                      value={filtersText}
                      onChange={(e) => setFiltersText(e.target.value)}
                      placeholder={service === 'mca' ? 'CompanyStateCode=MH\nCompanyStatus=Active' : 'state=Maharashtra'}
                    />
                  </Field>
                </>
              )}

              {service === 'worldbank' && (
                <>
                  <div className="exti-cols">
                    <Field label="Country ISO codes" hint="Comma or semicolon separated (e.g. IND, USA, WLD).">
                      <input type="text" value={wbCountries} onChange={(e) => setWbCountries(e.target.value)} placeholder="IND, USA" />
                    </Field>
                    <Field label="Latest years (1–20)">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={wbYears}
                        onChange={(e) => setWbYears(Math.max(1, Math.min(20, Number(e.target.value) || 5)))}
                      />
                    </Field>
                    <Field label="Page size (1–100)">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={wbPerPage}
                        onChange={(e) => setWbPerPage(Math.max(1, Math.min(100, Number(e.target.value) || 50)))}
                      />
                    </Field>
                  </div>

                  <div className="exti-topics">
                    <Field label="Search curated indicators">
                      <div className="exti-topic-add">
                        <input
                          type="search"
                          value={wbQuery}
                          onChange={(e) => setWbQuery(e.target.value)}
                          placeholder="Search GDP, inflation, trade, population…"
                        />
                        <Search size={15} aria-hidden />
                      </div>
                    </Field>

                    {wbLoading ? (
                      <div className="dbc-skeleton" style={{ minHeight: 64 }} />
                    ) : (
                      <div className="exti-checklist" role="group" aria-label="Curated World Bank indicators">
                        {wbCatalog.map((ind) => {
                          const checked = wbIndicators.includes(ind.code);
                          return (
                            <label key={ind.code} className="exti-check">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!checked && wbIndicators.length >= MAX_TOPICS}
                                onChange={() => toggleWbIndicator(ind.code)}
                              />
                              <span>
                                <strong>{ind.name}</strong>
                                <small>
                                  <code>{ind.code}</code> · {ind.topic}
                                </small>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    <div className="exti-topic-add">
                      <input
                        type="text"
                        aria-label="Custom World Bank indicator code"
                        value={wbCustomCode}
                        onChange={(e) => setWbCustomCode(e.target.value)}
                        placeholder="Or add indicator code (e.g. NY.GDP.MKTP.CD)"
                      />
                      <button type="button" className="dbc-btn" onClick={addCustomIndicator} disabled={wbIndicators.length >= MAX_TOPICS}>
                        <Plus size={14} aria-hidden /> Add code
                      </button>
                    </div>
                    {wbIndicators.length > 0 && (
                      <ul className="exti-chips" aria-label="Selected indicators">
                        {wbIndicators.map((code) => (
                          <li key={code} className="exti-chip">
                            <code>{code}</code>
                            <button type="button" aria-label={`Remove ${code}`} onClick={() => toggleWbIndicator(code)}>
                              <X size={13} aria-hidden />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}

              {(service === 'rbi' || service === 'sebi') && state.feeds && (
                <div className="dbc-field">
                  <span>Official {service.toUpperCase()} RSS feeds</span>
                  <div className="exti-checklist" role="group" aria-label="Official RSS feeds">
                    {state.feeds.map((feed) => (
                      <label key={feed.key} className="exti-check">
                        <input type="checkbox" checked={selectedFeeds.includes(feed.key)} onChange={() => toggleFeed(feed.key)} />
                        <span>
                          <strong>{feed.label}</strong>
                          <small>{feed.url}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {service !== 'worldbank' && (
                <div className="exti-topics">
                  <div className="dbc-field">
                    <span>
                      {spec.topicsLabel} ({topics.length}/{MAX_TOPICS})
                    </span>
                    <div className="exti-topic-add">
                      <input
                        type="text"
                        aria-label="Add watch topic"
                        value={topicDraft}
                        onChange={(e) => setTopicDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTopic();
                          }
                        }}
                        placeholder="Add topic and press Add"
                        maxLength={120}
                      />
                      <button type="button" className="dbc-btn" onClick={addTopic} disabled={topics.length >= MAX_TOPICS || !topicDraft.trim()}>
                        <Plus size={14} aria-hidden /> Add topic
                      </button>
                    </div>
                    <small>{spec.topicsHint}</small>
                  </div>

                  {topics.length > 0 && (
                    <ul className="exti-chips" aria-label="Watch topics">
                      {topics.map((t) => (
                        <li key={t} className="exti-chip">
                          <span>{t}</span>
                          <button type="button" aria-label={`Remove topic ${t}`} onClick={() => removeTopic(t)}>
                            <X size={13} aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="dbc-actions">
                <button type="submit" className="dbc-btn dbc-btn-glow" data-variant="primary" disabled={!!busy}>
                  <Save size={14} aria-hidden /> {busy === 'save' ? 'Saving…' : 'Save configuration'}
                </button>
                {!conn && state.configured && (
                  <button type="button" className="dbc-btn" onClick={() => void syncNow()} disabled={!canSync}>
                    <RefreshCw size={14} aria-hidden /> Sync now
                  </button>
                )}
              </div>
            </form>
          </div>

          <aside className="gd-aside" aria-label="About this connector">
            <div className="gd-side-card">
              <h4>
                <ShieldCheck size={15} aria-hidden /> Safety &amp; SSRF guards
              </h4>
              <ul>
                <li>{spec.safetyNote}</li>
                <li>User-Agent: EnterpriseBrain/1.0</li>
                <li>Up to 200 items per manual sync; deduplicated by URL hash</li>
                <li>Manual sync only (no background cron)</li>
              </ul>
            </div>
            {state.requires_api_key && (
              <div className="gd-side-card">
                <h4>
                  <KeyRound size={15} aria-hidden /> Credentials
                </h4>
                <p>
                  {state.has_api_key
                    ? 'An encrypted API key is stored for your tenant. It is never displayed or logged.'
                    : 'No API key is stored yet.'}
                </p>
              </div>
            )}
          </aside>
        </div>
      )}

      {confirmDisconnect && (
        <ConfirmDialog
          title={`Disconnect ${spec.title}?`}
          confirmLabel="Disconnect"
          busy={busy === 'disconnect'}
          body={<p>Removes the stored configuration, ETag cache, and encrypted API key for this service. Imported records remain in the Brain.</p>}
          onCancel={() => setConfirmDisconnect(false)}
          onConfirm={() => void disconnect()}
        />
      )}
    </div>
  );
}
