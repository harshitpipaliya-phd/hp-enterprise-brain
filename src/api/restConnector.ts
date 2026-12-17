import { request } from './client.js';

/** Generic REST API connector + inbound webhook. snake_case contract; secrets never come back (the webhook secret is returned once). */
export type RestAuthType = 'none' | 'bearer' | 'api_key_header' | 'basic';
export type RestPaginationType = 'none' | 'page' | 'offset' | 'cursor';

export interface RestPaginationParams {
  page_param?: string; size_param?: string; offset_param?: string; limit_param?: string; cursor_param?: string;
  next_cursor_path?: string; page_size?: number; start?: number;
}

export interface RestConnection {
  id: string; name: string; base_url: string; auth_type: RestAuthType; auth_header_name: string | null; has_secret: boolean;
  request_path: string; query_params: Record<string, string>; records_path: string; id_field: string; updated_field: string | null;
  since_param: string | null; pagination_type: RestPaginationType; pagination_params: RestPaginationParams;
  field_map: Record<string, string>; webhook_enabled: boolean; webhook_url: string | null;
  status: 'untested' | 'connected' | 'error'; status_message: string | null;
  last_sync_at: string | null; last_sync_status: 'running' | 'success' | 'partial' | 'failed' | null; last_sync_message: string | null;
  record_count: number; created_date: string | null;
}

/** Sent on create and update. `auth_secret` is write-only; omit it on update to keep the stored one. */
export interface RestConnectionInput {
  name: string; base_url: string; auth_type: RestAuthType; auth_secret?: string; auth_header_name?: string;
  request_path: string; query_params?: Record<string, string>; records_path: string; id_field: string;
  updated_field?: string; since_param?: string; pagination_type: RestPaginationType; pagination_params?: RestPaginationParams;
  field_map?: Record<string, string>; webhook_enabled?: boolean;
}

/** Shown exactly once, on create / enable / rotate. */
export interface WebhookSecret { url: string; secret: string; shown_once: boolean }
export interface RestSaved { connection: RestConnection; webhook?: WebhookSecret }

export interface RestTestResult {
  ok: boolean; status: number | null; error?: string; message?: string; record_count_in_page?: number;
  sample: Array<Record<string, string>>; detected_fields: string[];
}

const OPT = { camelAliases: false } as const;
const json = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body), ...OPT });

export const restConnectorApi = {
  list: (): Promise<{ connections: RestConnection[] }> => request('/rest-connections', { ...OPT, cacheTtlMs: 0 }),
  create: (input: RestConnectionInput): Promise<RestSaved> => request('/rest-connections', json('POST', input)),
  update: (id: string, input: Partial<RestConnectionInput>): Promise<RestSaved> => request(`/rest-connections/${id}`, json('PUT', input)),
  remove: (id: string): Promise<{ deleted: boolean }> => request(`/rest-connections/${id}`, json('DELETE')),
  test: (id: string): Promise<RestTestResult> => request(`/rest-connections/${id}/test`, json('POST')),
  sync: (id: string): Promise<{ connection: RestConnection; run: { id: string } }> => request(`/rest-connections/${id}/sync`, json('POST')),
  rotateWebhook: (id: string): Promise<RestSaved> => request(`/rest-connections/${id}/webhook/rotate`, json('POST')),
};
