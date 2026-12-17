import { request } from './client.js';

/** Group 5: HR & Identity Connectors (Workday, Darwinbox, Okta, Microsoft Entra ID). snake_case contract; secrets are write-only. */
export type HrIdentityService = 'workday' | 'darwinbox' | 'okta' | 'entra';
export type HrConnectionStatus = 'untested' | 'connected' | 'syncing' | 'reauthorize' | 'error';

export interface HrIdentityScope {
  sync_users?: boolean;
  sync_groups?: boolean;
}

export interface HrIdentityConnection {
  id: string;
  service: HrIdentityService;
  base_url: string | null;
  auth_type: string | null;
  username_or_key: string | null;
  has_secret: boolean;
  account_name: string | null;
  scope: HrIdentityScope | null;
  field_map: Record<string, string> | null;
  status: HrConnectionStatus;
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: 'running' | 'success' | 'partial' | 'failed' | null;
  last_sync_message: string | null;
  record_count: number;
  created_date: string | null;
}

export interface EntraCredentialsMeta {
  source: 'entra' | 'microsoft_settings' | null;
  client_id: string | null;
  directory: string;
  has_ms_settings_table: boolean;
}

export interface HrIdentityState {
  ready: boolean;
  services: Record<HrIdentityService, HrIdentityConnection | null>;
  entra: {
    configured: boolean;
    credentials: EntraCredentialsMeta;
    redirect_uri: string;
    scopes: string;
  };
}

export interface WorkdaySaveInput {
  base_url: string;
  auth_type: 'basic' | 'bearer';
  username_or_key?: string;
  secret?: string;
  field_map?: Record<string, string>;
}

export interface DarwinboxSaveInput {
  base_url: string;
  api_key?: string;
  dataset_key?: string;
  field_map?: Record<string, string>;
}

export interface OktaSaveInput {
  base_url: string;
  secret?: string;
  scope?: HrIdentityScope;
}

export interface EntraSaveInput {
  client_id?: string;
  client_secret?: string;
  directory?: string;
  clear_credentials?: boolean;
  scope?: HrIdentityScope;
}

export type HrSaveInput = WorkdaySaveInput | DarwinboxSaveInput | OktaSaveInput | EntraSaveInput;

export interface HrTestResult {
  ok: boolean;
  status: number | null;
  error?: string;
  message?: string;
  columns?: string[];
  allowed_fields?: string[];
  record_count_in_sample?: number;
  user_count_in_sample?: number;
  group_count_in_sample?: number;
  sample: Array<Record<string, string>>;
}

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  ...OPT,
});

export const hrIdentityApi = {
  state: (): Promise<HrIdentityState> => request('/hr-identity', FRESH),
  save: (service: HrIdentityService, input: HrSaveInput): Promise<{ connection: HrIdentityConnection; state: HrIdentityState }> =>
    request(`/hr-identity/${service}`, json('PUT', input)),
  remove: (service: HrIdentityService): Promise<{ disconnected: boolean }> =>
    request(`/hr-identity/${service}`, json('DELETE')),
  test: (service: HrIdentityService): Promise<HrTestResult> =>
    request(`/hr-identity/${service}/test`, json('POST')),
  connectEntra: (): Promise<{ url: string }> =>
    request('/hr-identity/entra/connect', json('POST')),
  sync: (service: HrIdentityService): Promise<{ connection: HrIdentityConnection }> =>
    request(`/hr-identity/${service}/sync`, json('POST')),
};
