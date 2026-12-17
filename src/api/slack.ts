import { request } from './client.js';

/** Slack connector (public channels -> messages). snake_case contract; tenant comes from the token, tokens never reach the browser. */
export type SlackStatus = 'connected' | 'syncing' | 'reauthorize' | 'error';

export interface SlackConnection {
  id: string; service: 'slack'; account_email: null; account_name: string | null;
  scope: { channel_ids?: string[]; channel_names?: Record<string, string>; days_back?: number } | null;
  status: SlackStatus; status_message: string | null;
  last_sync_at: string | null; last_sync_status: string | null; last_sync_message: string | null;
  record_count: number | null; created_date: string | null;
}
export interface SlackCredentials { source: 'app' | null; client_id: string | null; can_save: boolean }
export interface SlackState { ready: boolean; configured: boolean; credentials: SlackCredentials; redirect_uri: string; connection: SlackConnection | null }
export interface SlackChannel { id: string; name: string; num_members: number | null; is_member: boolean }
export type SlackDays = 30 | 90 | 180 | 365;
export interface SlackScopeBody { channel_ids: string[]; days_back: SlackDays }

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body), ...OPT });

export const slackApi = {
  state: (): Promise<SlackState> => request('/slack', FRESH),
  saveCredentials: (client_id: string, client_secret: string): Promise<SlackState> => request('/slack/credentials', json('PUT', { client_id, client_secret })),
  clearCredentials: (): Promise<SlackState> => request('/slack/credentials', json('DELETE')),
  connect: (): Promise<{ url: string }> => request('/slack/connect', json('POST')),
  channels: (): Promise<{ channels: SlackChannel[] }> => request('/slack/channels', FRESH),
  setScope: (body: SlackScopeBody): Promise<{ connection: SlackConnection }> => request('/slack/scope', json('PUT', body)),
  sync: (): Promise<{ connection: SlackConnection }> => request('/slack/sync', json('POST')),
  disconnect: (): Promise<unknown> => request('/slack', json('DELETE')),
};
