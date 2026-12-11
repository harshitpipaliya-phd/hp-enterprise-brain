import { request } from './client.js';

/** Google Drive connector client. snake_case contract; tokens never reach the browser. */
export type DriveStatus = 'connected' | 'reauthorize' | 'disconnected';

export interface DriveConnection {
  id: string; account_email: string | null; folder_id: string | null; folder_name: string | null;
  status: DriveStatus; status_message: string | null; last_sync_at: string | null;
  last_sync_status: 'running' | 'success' | 'partial' | 'failed' | null; last_sync_message: string | null;
  record_count: number; created_date: string | null;
}
export interface DriveCredentials { source: 'app' | 'server' | null; client_id: string | null; can_save: boolean }
export interface DriveState { ready: boolean; configured: boolean; credentials: DriveCredentials; redirect_uri: string; connection: DriveConnection | null }
export interface DriveFolder { id: string; name: string }

const OPT = { camelAliases: false } as const;
const json = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body), ...OPT });

export const googleDriveApi = {
  state: (): Promise<DriveState> => request('/google-drive', { ...OPT, cacheTtlMs: 0 }),
  saveCredentials: (client_id: string, client_secret: string): Promise<DriveState> => request('/google-drive/credentials', json('PUT', { client_id, client_secret })),
  clearCredentials: (): Promise<DriveState> => request('/google-drive/credentials', json('DELETE')),
  connect: (): Promise<{ auth_url: string }> => request('/google-drive/connect', json('POST')),
  folders: (parent: string): Promise<{ parent: string; folders: DriveFolder[] }> =>
    request(`/google-drive/folders?parent=${encodeURIComponent(parent)}`, { ...OPT, cacheTtlMs: 0 }),
  chooseFolder: (folder_id: string): Promise<{ connection: DriveConnection }> => request('/google-drive/folder', json('PUT', { folder_id })),
  sync: (): Promise<{ connection: DriveConnection }> => request('/google-drive/sync', json('POST')),
  disconnect: (): Promise<{ disconnected: boolean }> => request('/google-drive', json('DELETE')),
};
