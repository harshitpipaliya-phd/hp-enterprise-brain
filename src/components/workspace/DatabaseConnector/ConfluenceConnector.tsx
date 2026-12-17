import { useEffect, useState } from 'react';
import { BookText, FileText, Lock, ShieldCheck } from 'lucide-react';
import {
  atlassianApi,
  type AtlassianConnection,
  type AtlassianSite,
  type ConfluenceScope,
  type ConfluenceSpace,
} from '../../../api/atlassianNotion';
import AtlassianConnector, { type AtlassianCallback, type AtlassianConfig, type AtlassianScopeProps } from './AtlassianConnector';

export const MAX_CONFLUENCE_SPACES = 10;

const CONFIG: AtlassianConfig = {
  title: 'Confluence',
  eyebrow: 'Read-only · Cloud spaces you pick',
  blurb: 'Import technical documentation, runbooks, and team knowledge from the Confluence Cloud spaces you choose. Nothing in Confluence is ever modified.',
  Icon: BookText,
  signInBlurb: 'You will sign in with Atlassian and approve read-only access to Confluence spaces and pages. Next, you choose the site and spaces to sync.',
  permissions: 'read:confluence-content.all, read:confluence-space.summary, offline_access',
  itemsLabel: 'Pages indexed',
  scopeButtonLabel: 'Choose spaces',
  scopeStepHint: 'Pick up to 10 spaces',
  disconnectNote: 'Pages already imported stay in the Brain.',
  aside: [
    {
      title: 'What gets imported',
      Icon: FileText,
      items: [
        `Pages from up to ${MAX_CONFLUENCE_SPACES} spaces in your Confluence Cloud site`,
        'HTML storage format is converted to clean plain text (capped at 4,000 characters)',
        'Incremental sync tracks page versions and modified timestamps',
      ],
    },
    {
      title: 'Safety',
      Icon: ShieldCheck,
      items: [
        'Read-only OAuth 2.0 (3LO). Nothing in Confluence is changed',
        'Tokens and sync cursors are encrypted and removed on disconnect',
        'Sync runs only when you press Sync now',
      ],
    },
  ],
};

function ConfluenceScopePicker({ conn, busy, act, onSaved, onCancel }: AtlassianScopeProps) {
  const savedScope = (conn.scope ?? {}) as ConfluenceScope;
  const [sites, setSites] = useState<AtlassianSite[] | null>(null);
  const [siteId, setSiteId] = useState<string>(savedScope.site_id ?? conn.cloud_id ?? '');
  const [spaces, setSpaces] = useState<ConfluenceSpace[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() => (savedScope.space_ids ?? []).slice(0, MAX_CONFLUENCE_SPACES));
  const [query, setQuery] = useState('');

  useEffect(() => {
    void act('sites', async () => {
      const list = (await atlassianApi.confluenceSites()).sites ?? [];
      setSites(list);
      if (!siteId && list.length > 0) {
        setSiteId(list[0].id);
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!siteId) {
      setSpaces(null);
      return;
    }
    setSpaces(null);
    void act('spaces', async () => {
      setSpaces((await atlassianApi.confluenceSpaces(siteId)).spaces ?? []);
    });
  }, [siteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const full = picked.length >= MAX_CONFLUENCE_SPACES;
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_CONFLUENCE_SPACES ? p : [...p, id]));
  const shown = (spaces ?? []).filter(
    (s) =>
      s.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      s.key.toLowerCase().includes(query.trim().toLowerCase())
  );

  const save = () => {
    if (!siteId) return;
    void act('scope', async () => {
      onSaved((await atlassianApi.setConfluenceScope(siteId, picked)).connection);
    });
  };

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose Confluence spaces">
      <div className="sl-picker-head">
        <h3>Confluence site &amp; spaces</h3>
        <span className="sl-count" aria-live="polite" data-full={String(full)}>
          {picked.length} of {MAX_CONFLUENCE_SPACES} selected
        </span>
      </div>

      {sites && sites.length > 0 && (
        <label className="dbc-field an-site-row">
          <span>Atlassian site</span>
          <select
            aria-label="Atlassian site"
            value={siteId}
            onChange={(e) => {
              setSiteId(e.target.value);
              setPicked([]);
            }}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.url})
              </option>
            ))}
          </select>
        </label>
      )}
      {sites && sites.length === 0 && (
        <p className="dbc-muted">No accessible Confluence sites were found for this Atlassian connection.</p>
      )}

      <input
        className="sl-search dbc-input"
        type="search"
        aria-label="Search spaces"
        placeholder="Search spaces by name or key"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {spaces === null && siteId && (
        <div className="gd-tiles" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="dbc-skeleton gd-tile-skel" />
          ))}
        </div>
      )}
      {spaces?.length === 0 && <p className="dbc-muted">No Confluence spaces were found on this site.</p>}
      {spaces && spaces.length > 0 && shown.length === 0 && (
        <p className="dbc-muted">No space matches “{query}”.</p>
      )}
      {shown.length > 0 && (
        <ul className="sl-checks" aria-label="Spaces">
          {shown.map((s) => {
            const on = picked.includes(s.id);
            return (
              <li key={s.id} data-on={String(on)}>
                <label>
                  <input
                    type="checkbox"
                    aria-label={s.name}
                    checked={on}
                    disabled={!on && full}
                    onChange={() => toggle(s.id)}
                  />
                  <span className="sl-check-name">{s.name}</span>
                  <small className="an-kind">{s.key}</small>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {full && (
        <small className="sl-note">
          You have reached the limit of {MAX_CONFLUENCE_SPACES} spaces. Untick one to choose another.
        </small>
      )}

      <div className="sl-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Only current pages inside the spaces you tick are read.</li>
          <li>Page body text is stripped from HTML and capped at 4,000 characters.</li>
        </ul>
      </div>

      <div className="dbc-actions">
        <button
          type="button"
          className="dbc-btn dbc-btn-glow"
          data-variant="primary"
          onClick={save}
          disabled={!siteId || picked.length === 0 || busy === 'scope'}
        >
          {busy === 'scope' ? 'Saving…' : 'Use this scope'}
        </button>
        <button type="button" className="dbc-btn" onClick={onCancel}>
          Cancel
        </button>
        {picked.length === 0 && spaces && spaces.length > 0 && (
          <small className="sl-note">Tick at least one space.</small>
        )}
      </div>
    </div>
  );
}

const scopeSummary = (c: AtlassianConnection | null): string | null => {
  const scope = (c?.scope ?? null) as ConfluenceScope | null;
  const n = scope?.space_ids?.length ?? 0;
  return n > 0 ? `${n} space${n === 1 ? '' : 's'}${scope?.site_name ? ` · ${scope.site_name}` : ''}` : null;
};

export default function ConfluenceConnector({ callback = null }: { callback?: AtlassianCallback }) {
  return (
    <AtlassianConnector
      service="confluence"
      callback={callback}
      config={CONFIG}
      scopeSummary={scopeSummary}
      renderScope={(p) => <ConfluenceScopePicker {...p} />}
    />
  );
}
