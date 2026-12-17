import { request } from './client.js';

/** Microsoft connectors (SharePoint, Outlook, OneDrive, Teams). snake_case contract; tenant comes from the token, tokens never reach the browser. */
export type MsService = 'sharepoint' | 'outlook' | 'onedrive' | 'teams';
export type MsStatus = 'connected' | 'syncing' | 'reauthorize' | 'error';

export interface MsConnection {
  id: string; service: MsService; account_email: string | null; account_name: string | null;
  scope: Record<string, unknown> | null; status: MsStatus; status_message: string | null;
  last_sync_at: string | null; last_sync_status: string | null; last_sync_message: string | null;
  record_count: number | null; created_date: string | null;
}
export interface MsCredentials { source: 'app' | 'server' | null; client_id: string | null; directory: string | null; can_save: boolean }
export interface MsState {
  ready: boolean; configured: boolean; credentials: MsCredentials; redirect_uri: string;
  services: { sharepoint: MsConnection | null; outlook: MsConnection | null; onedrive?: MsConnection | null; teams?: MsConnection | null };
}
export interface MsSite { id: string; name: string; web_url: string }
export interface MsDrive { id: string; name: string }
export interface MsFolder { id: string; name: string; path: string }
export interface MsMailFolder { id: string; name: string; total_items: number | null }

export interface OneDriveFolders { parent: string; drive: { id: string; name: string }; folders: Array<{ id: string; name: string }> }
export interface OneDriveScopeBody { folder_id?: string; folder_name?: string; folder_path?: string }
export interface MsTeamsChannel { team_id: string; team_name: string; channel_id: string; channel_name: string }
export interface TeamsScopeBody { channels: Array<{ team_id: string; channel_id: string }>; days_back: 30 | 90 | 180 | 365 }

export interface SharePointScopeBody {
  site_id: string; site_name: string; drive_id: string; drive_name: string;
  folder_id?: string; folder_name?: string; folder_path?: string;
}
export interface OutlookScopeBody { folder_ids: string[]; include_calendar: boolean; days_back: 30 | 90 | 180 | 365 }

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body), ...OPT });
const enc = encodeURIComponent;
/** The API answers { connection }; accept a bare connection too. */
const conn = (r: MsConnection | { connection: MsConnection }): MsConnection => ('connection' in r ? r.connection : r);

export const microsoftApi = {
  state: (): Promise<MsState> => request('/microsoft', FRESH),
  saveCredentials: (client_id: string, client_secret: string, directory?: string): Promise<MsState> =>
    request('/microsoft/credentials', json('PUT', { client_id, client_secret, ...(directory ? { directory } : {}) })),
  clearCredentials: (): Promise<MsState> => request('/microsoft/credentials', json('DELETE')),
  connect: (service: MsService): Promise<{ url: string }> => request(`/microsoft/${service}/connect`, json('POST')),
  sites: (search: string): Promise<{ sites: MsSite[] }> => request(`/microsoft/sharepoint/sites?search=${enc(search)}`, FRESH),
  drives: (siteId: string): Promise<{ drives: MsDrive[] }> => request(`/microsoft/sharepoint/sites/${enc(siteId)}/drives`, FRESH),
  folders: (driveId: string, parent?: string): Promise<{ parent: string; folders: MsFolder[] }> =>
    request(`/microsoft/sharepoint/drives/${enc(driveId)}/folders${parent ? `?parent=${enc(parent)}` : ''}`, FRESH),
  setSharePointScope: (body: SharePointScopeBody): Promise<MsConnection> => request('/microsoft/sharepoint/scope', json('PUT', body)).then(conn),
  outlookFolders: (): Promise<{ folders: MsMailFolder[] }> => request('/microsoft/outlook/folders', FRESH).then((r: { folders?: Array<MsMailFolder & { total?: number }> }) => ({
    folders: (r.folders ?? []).map((f) => ({ ...f, total_items: f.total_items ?? f.total ?? null })),
  })),
  setOutlookScope: (body: OutlookScopeBody): Promise<MsConnection> => request('/microsoft/outlook/scope', json('PUT', body)).then(conn),
  oneDriveFolders: (parent?: string): Promise<OneDriveFolders> => request(`/microsoft/onedrive/folders${parent ? `?parent=${enc(parent)}` : ''}`, FRESH),
  setOneDriveScope: (body: OneDriveScopeBody): Promise<MsConnection> => request('/microsoft/onedrive/scope', json('PUT', body)).then(conn),
  teamsChannels: (): Promise<{ channels: MsTeamsChannel[] }> => request('/microsoft/teams/channels', FRESH),
  setTeamsScope: (body: TeamsScopeBody): Promise<MsConnection> => request('/microsoft/teams/scope', json('PUT', body)).then(conn),
  sync: (service: MsService): Promise<MsConnection> => request(`/microsoft/${service}/sync`, json('POST')).then(conn),
  disconnect: (service: MsService): Promise<unknown> => request(`/microsoft/${service}`, json('DELETE')),
};
