import { request } from './client.js';

/** Notion & Atlassian (Confluence Cloud, Jira Cloud) connectors. snake_case contract; secrets/tokens never leave the server. */
export type ConnectorStatus = 'connected' | 'syncing' | 'reauthorize' | 'error';

export interface NotionScopeItem {
  id: string;
  type: 'page' | 'database';
  title?: string;
}

export interface NotionConnection {
  id: string;
  service: 'notion';
  workspace_id: string | null;
  workspace_name: string | null;
  account_name: string | null;
  scope: { items?: NotionScopeItem[] } | null;
  status: ConnectorStatus;
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: string | null;
  last_sync_message: string | null;
  record_count: number | null;
  created_date: string | null;
}

export interface NotionState {
  ready: boolean;
  configured: boolean;
  credentials: { source: 'app' | null; can_save: boolean };
  connection: NotionConnection | null;
}

export interface NotionSearchItem {
  id: string;
  object: 'page' | 'database';
  title: string;
  url: string;
  last_edited_time: string;
  parent_type: string;
}

export type AtlassianServiceName = 'confluence' | 'jira';

export interface ConfluenceScope {
  site_id?: string;
  site_name?: string;
  site_url?: string;
  space_ids?: string[];
  space_names?: Record<string, string>;
}

export interface JiraScope {
  site_id?: string;
  site_name?: string;
  site_url?: string;
  project_keys?: string[];
  project_names?: Record<string, string>;
}

export interface AtlassianConnection {
  id: string;
  service: AtlassianServiceName;
  cloud_id: string | null;
  site_url: string | null;
  account_email: string | null;
  account_name: string | null;
  scope: ConfluenceScope | JiraScope | null;
  status: ConnectorStatus;
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: string | null;
  last_sync_message: string | null;
  record_count: number | null;
  created_date: string | null;
}

export interface AtlassianState {
  ready: boolean;
  configured: boolean;
  credentials: { source: 'app' | null; client_id: string | null; can_save: boolean };
  redirect_uri: string;
  services: {
    confluence: AtlassianConnection | null;
    jira: AtlassianConnection | null;
  };
}

export interface AtlassianSite {
  id: string;
  name: string;
  url: string;
  scopes: string[];
}

export interface ConfluenceSpace {
  id: string;
  key: string;
  name: string;
  type: string;
  status: string;
}

export interface JiraProject {
  id: string;
  key: string;
  name: string;
  project_type: string;
}

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  ...OPT,
});

export const notionApi = {
  state: (): Promise<NotionState> => request('/notion', FRESH),
  saveCredentials: (token: string): Promise<NotionState> => request('/notion/credentials', json('PUT', { token })),
  clearCredentials: (): Promise<NotionState> => request('/notion/credentials', json('DELETE')),
  pages: (query = ''): Promise<{ pages: NotionSearchItem[] }> =>
    request(`/notion/pages${query ? `?query=${encodeURIComponent(query)}` : ''}`, FRESH),
  setScope: (items: Array<{ id: string; type: 'page' | 'database' }>): Promise<{ connection: NotionConnection }> =>
    request('/notion/scope', json('PUT', { items })),
  sync: (): Promise<{ connection: NotionConnection }> => request('/notion/sync', json('POST')),
  disconnect: (): Promise<{ disconnected: boolean }> => request('/notion', json('DELETE')),
};

export const atlassianApi = {
  state: (): Promise<AtlassianState> => request('/atlassian', FRESH),
  saveCredentials: (client_id: string, client_secret: string): Promise<AtlassianState> =>
    request('/atlassian/credentials', json('PUT', { client_id, client_secret })),
  clearCredentials: (): Promise<AtlassianState> => request('/atlassian/credentials', json('DELETE')),
  connect: (service: AtlassianServiceName): Promise<{ url: string }> =>
    request(`/atlassian/${service}/connect`, json('POST')),
  confluenceSites: (): Promise<{ sites: AtlassianSite[] }> => request('/atlassian/confluence/sites', FRESH),
  confluenceSpaces: (siteId: string): Promise<{ spaces: ConfluenceSpace[] }> =>
    request(`/atlassian/confluence/spaces?site_id=${encodeURIComponent(siteId)}`, FRESH),
  setConfluenceScope: (site_id: string, space_ids: string[]): Promise<{ connection: AtlassianConnection }> =>
    request('/atlassian/confluence/scope', json('PUT', { site_id, space_ids })),
  jiraSites: (): Promise<{ sites: AtlassianSite[] }> => request('/atlassian/jira/sites', FRESH),
  jiraProjects: (siteId: string): Promise<{ projects: JiraProject[] }> =>
    request(`/atlassian/jira/projects?site_id=${encodeURIComponent(siteId)}`, FRESH),
  setJiraScope: (site_id: string, project_keys: string[]): Promise<{ connection: AtlassianConnection }> =>
    request('/atlassian/jira/scope', json('PUT', { site_id, project_keys })),
  sync: (service: AtlassianServiceName): Promise<{ connection: AtlassianConnection }> =>
    request(`/atlassian/${service}/sync`, json('POST')),
  disconnect: (service: AtlassianServiceName): Promise<{ disconnected: boolean }> =>
    request(`/atlassian/${service}`, json('DELETE')),
};
