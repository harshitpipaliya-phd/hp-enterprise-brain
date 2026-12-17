import { request } from './client.js';

/** Gmail + Google Calendar connectors. snake_case contract; tenant comes from the token, tokens never reach the browser.
 *  The Google app keys are shared with the Google Drive connector (googleDriveApi.saveCredentials). */
export type GwsService = 'gmail' | 'calendar';
export type GwsStatus = 'connected' | 'syncing' | 'reauthorize' | 'error';
export type GwsDays = 30 | 90 | 180 | 365;

export interface GwsConnection {
  id: string; service: GwsService; account_email: string | null; account_name: string | null;
  scope: Record<string, unknown> | null; status: GwsStatus; status_message: string | null;
  last_sync_at: string | null; last_sync_status: string | null; last_sync_message: string | null;
  record_count: number | null; created_date: string | null;
}
export interface GwsCredentials { source: 'app' | 'server' | null; client_id: string | null }
export interface GwsState {
  ready: boolean; configured: boolean; credentials: GwsCredentials; redirect_uri: string;
  services: { gmail: GwsConnection | null; calendar: GwsConnection | null };
}
export interface GwsLabel { id: string; name: string; type: string }
export interface GwsCalendar { id: string; name: string; primary: boolean }
export interface GmailScopeBody { label_ids: string[]; days_back: GwsDays }
export interface CalendarScopeBody { calendar_ids: string[]; days_back: GwsDays }

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body), ...OPT });
/** The API answers { connection }; accept a bare connection too. */
const conn = (r: GwsConnection | { connection: GwsConnection }): GwsConnection => ('connection' in r ? r.connection : r);

export const googleWorkspaceApi = {
  state: (): Promise<GwsState> => request('/google-workspace', FRESH),
  connect: (service: GwsService): Promise<{ url: string }> => request(`/google-workspace/${service}/connect`, json('POST')),
  labels: (): Promise<{ labels: GwsLabel[] }> => request('/google-workspace/gmail/labels', FRESH),
  setGmailScope: (body: GmailScopeBody): Promise<GwsConnection> => request('/google-workspace/gmail/scope', json('PUT', body)).then(conn),
  calendars: (): Promise<{ calendars: GwsCalendar[] }> => request('/google-workspace/calendar/calendars', FRESH),
  setCalendarScope: (body: CalendarScopeBody): Promise<GwsConnection> => request('/google-workspace/calendar/scope', json('PUT', body)).then(conn),
  sync: (service: GwsService): Promise<GwsConnection> => request(`/google-workspace/${service}/sync`, json('POST')).then(conn),
  disconnect: (service: GwsService): Promise<unknown> => request(`/google-workspace/${service}`, json('DELETE')),
};
