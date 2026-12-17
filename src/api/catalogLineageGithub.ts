import { request } from './client.js';

export type ClgService = 'atlan' | 'openmetadata' | 'dbt' | 'openlineage' | 'github';
export type ClgGroup = 'catalog' | 'lineage' | 'github';

export interface ClgConfig {
  asset_types?: string[];
  entity_types?: string[];
  account_id?: number;
  project_ids?: number[];
  repos?: string[];
  [key: string]: unknown;
}

export interface ClgConnection {
  id: string;
  service: ClgService;
  name: string;
  base_url: string | null;
  has_secret: boolean;
  config: ClgConfig;
  webhook_enabled: boolean;
  webhook_url: string | null;
  status: 'untested' | 'connected' | 'error';
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: 'running' | 'success' | 'partial' | 'failed' | null;
  last_sync_message: string | null;
  record_count: number;
  created_date: string | null;
}

export interface ClgConnectionInput {
  service?: ClgService;
  name: string;
  base_url?: string | null;
  secret?: string;
  config?: ClgConfig;
  webhook_enabled?: boolean;
}

export interface ClgWebhookSecret {
  url: string;
  secret: string;
  shown_once: boolean;
}

export interface ClgSaved {
  connection: ClgConnection;
  webhook?: ClgWebhookSecret;
}

export interface ClgTestResult {
  ok: boolean;
  status: number | null;
  error?: string;
  message?: string;
  total_found?: number;
  repos_sampled?: number;
  sample: Array<Record<string, string>>;
}

export interface ClgRepoItem {
  full_name: string;
  name: string;
  private: boolean;
  default_branch: string;
  updated_at: string;
  description: string;
}

export interface ClgDiscoverResult {
  repos?: ClgRepoItem[];
  accounts?: Array<{ id: number; name: string }>;
  projects?: Array<{ id: number; name: string }>;
  entity_types?: string[];
  asset_types?: string[];
}

const OPT = { camelAliases: false } as const;
const json = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  ...OPT,
});

export const clgApi = {
  list: (params?: { group?: ClgGroup; service?: ClgService }): Promise<{ connections: ClgConnection[] }> => {
    const qs = new URLSearchParams();
    if (params?.group) qs.set('group', params.group);
    if (params?.service) qs.set('service', params.service);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/clg-connections${suffix}`, { ...OPT, cacheTtlMs: 0 });
  },
  create: (input: ClgConnectionInput): Promise<ClgSaved> => request('/clg-connections', json('POST', input)),
  update: (id: string, input: Partial<ClgConnectionInput>): Promise<ClgSaved> =>
    request(`/clg-connections/${id}`, json('PUT', input)),
  remove: (id: string): Promise<{ deleted: boolean }> => request(`/clg-connections/${id}`, json('DELETE')),
  test: (id: string): Promise<ClgTestResult> => request(`/clg-connections/${id}/test`, json('POST')),
  discover: (id: string): Promise<ClgDiscoverResult> => request(`/clg-connections/${id}/discover`, json('POST')),
  repos: (id: string): Promise<ClgDiscoverResult> => request(`/clg-connections/${id}/repos`, { ...OPT, cacheTtlMs: 0 }),
  sync: (id: string): Promise<{ connection: ClgConnection }> => request(`/clg-connections/${id}/sync`, json('POST')),
  rotateWebhook: (id: string): Promise<ClgSaved> => request(`/clg-connections/${id}/webhook/rotate`, json('POST')),
};
