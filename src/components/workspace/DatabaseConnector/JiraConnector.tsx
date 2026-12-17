import { useEffect, useState } from 'react';
import { FolderKanban, ListChecks, Lock, ShieldCheck } from 'lucide-react';
import {
  atlassianApi,
  type AtlassianConnection,
  type AtlassianSite,
  type JiraProject,
  type JiraScope,
} from '../../../api/atlassianNotion';
import AtlassianConnector, { type AtlassianCallback, type AtlassianConfig, type AtlassianScopeProps } from './AtlassianConnector';

export const MAX_JIRA_PROJECTS = 10;

const CONFIG: AtlassianConfig = {
  title: 'Jira',
  eyebrow: 'Read-only · Cloud projects you pick',
  blurb: 'Import issues, status, priorities, assignees, descriptions, and recent comments from the Jira Cloud projects you choose. Nothing in Jira is ever changed.',
  Icon: FolderKanban,
  signInBlurb: 'You will sign in with Atlassian and approve read-only access to Jira work items and users. Next, you choose the site and projects to sync.',
  permissions: 'read:jira-work, read:jira-user, offline_access',
  itemsLabel: 'Issues indexed',
  scopeButtonLabel: 'Choose projects',
  scopeStepHint: 'Pick up to 10 projects',
  disconnectNote: 'Issues already imported stay in the Brain.',
  aside: [
    {
      title: 'What gets imported',
      Icon: ListChecks,
      items: [
        `Issues from up to ${MAX_JIRA_PROJECTS} projects in your Jira Cloud site`,
        'Key, summary, status, assignee, priority, labels, description excerpt, and recent comments',
        'Incremental JQL sync by updated timestamp',
      ],
    },
    {
      title: 'Safety',
      Icon: ShieldCheck,
      items: [
        'Read-only OAuth 2.0 (3LO). Nothing in Jira is modified',
        'Tokens and sync cursors are encrypted and removed on disconnect',
        'Sync runs only when you press Sync now',
      ],
    },
  ],
};

function JiraScopePicker({ conn, busy, act, onSaved, onCancel }: AtlassianScopeProps) {
  const savedScope = (conn.scope ?? {}) as JiraScope;
  const [sites, setSites] = useState<AtlassianSite[] | null>(null);
  const [siteId, setSiteId] = useState<string>(savedScope.site_id ?? conn.cloud_id ?? '');
  const [projects, setProjects] = useState<JiraProject[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() => (savedScope.project_keys ?? []).slice(0, MAX_JIRA_PROJECTS));
  const [query, setQuery] = useState('');

  useEffect(() => {
    void act('sites', async () => {
      const list = (await atlassianApi.jiraSites()).sites ?? [];
      setSites(list);
      if (!siteId && list.length > 0) {
        setSiteId(list[0].id);
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!siteId) {
      setProjects(null);
      return;
    }
    setProjects(null);
    void act('projects', async () => {
      setProjects((await atlassianApi.jiraProjects(siteId)).projects ?? []);
    });
  }, [siteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const full = picked.length >= MAX_JIRA_PROJECTS;
  const toggle = (key: string) =>
    setPicked((p) => (p.includes(key) ? p.filter((x) => x !== key) : p.length >= MAX_JIRA_PROJECTS ? p : [...p, key]));
  const shown = (projects ?? []).filter(
    (p) =>
      p.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      p.key.toLowerCase().includes(query.trim().toLowerCase())
  );

  const save = () => {
    if (!siteId) return;
    void act('scope', async () => {
      onSaved((await atlassianApi.setJiraScope(siteId, picked)).connection);
    });
  };

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose Jira projects">
      <div className="sl-picker-head">
        <h3>Jira site &amp; projects</h3>
        <span className="sl-count" aria-live="polite" data-full={String(full)}>
          {picked.length} of {MAX_JIRA_PROJECTS} selected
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
        <p className="dbc-muted">No accessible Jira sites were found for this Atlassian connection.</p>
      )}

      <input
        className="sl-search dbc-input"
        type="search"
        aria-label="Search projects"
        placeholder="Search projects by name or key"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {projects === null && siteId && (
        <div className="gd-tiles" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="dbc-skeleton gd-tile-skel" />
          ))}
        </div>
      )}
      {projects?.length === 0 && <p className="dbc-muted">No Jira projects were found on this site.</p>}
      {projects && projects.length > 0 && shown.length === 0 && (
        <p className="dbc-muted">No project matches “{query}”.</p>
      )}
      {shown.length > 0 && (
        <ul className="sl-checks" aria-label="Projects">
          {shown.map((p) => {
            const on = picked.includes(p.key);
            return (
              <li key={p.key} data-on={String(on)}>
                <label>
                  <input
                    type="checkbox"
                    aria-label={p.name}
                    checked={on}
                    disabled={!on && full}
                    onChange={() => toggle(p.key)}
                  />
                  <span className="sl-check-name">{p.name}</span>
                  <small className="an-kind">{p.key}</small>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {full && (
        <small className="sl-note">
          You have reached the limit of {MAX_JIRA_PROJECTS} projects. Untick one to choose another.
        </small>
      )}

      <div className="sl-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Only issues from the projects you tick are imported.</li>
          <li>Descriptions and recent comments are converted to plain text and capped.</li>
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
        {picked.length === 0 && projects && projects.length > 0 && (
          <small className="sl-note">Tick at least one project.</small>
        )}
      </div>
    </div>
  );
}

const scopeSummary = (c: AtlassianConnection | null): string | null => {
  const scope = (c?.scope ?? null) as JiraScope | null;
  const n = scope?.project_keys?.length ?? 0;
  return n > 0 ? `${n} project${n === 1 ? '' : 's'}${scope?.site_name ? ` · ${scope.site_name}` : ''}` : null;
};

export default function JiraConnector({ callback = null }: { callback?: AtlassianCallback }) {
  return (
    <AtlassianConnector
      service="jira"
      callback={callback}
      config={CONFIG}
      scopeSummary={scopeSummary}
      renderScope={(p) => <JiraScopePicker {...p} />}
    />
  );
}
