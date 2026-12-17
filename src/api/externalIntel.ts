import { request } from './client.js';

/** Group 8: External Intelligence Connectors. snake_case contract; tenant comes from the verified JWT. */
export type ExternalIntelService =
  | 'gsearch'
  | 'gnews'
  | 'worldbank'
  | 'datagovin'
  | 'mca'
  | 'rbi'
  | 'sebi';

export interface ExternalIntelQuota {
  date: string;
  used: number;
  cap: number;
  remaining: number;
}

export interface ExternalIntelFeedOption {
  key: string;
  label: string;
  url: string;
}

export interface WorldBankIndicator {
  code: string;
  name: string;
  topic: string;
  unit: string;
  description: string;
}

export interface ExternalIntelConfig {
  cx?: string;
  topics?: string[];
  hl?: string;
  gl?: string;
  indicators?: string[];
  countries?: string[];
  per_page?: number;
  latest_years?: number;
  max_pages?: number;
  resource_id?: string;
  filters?: Record<string, string>;
  limit?: number;
  feeds?: string[];
}

export interface ExternalIntelConnection {
  id: string;
  service: ExternalIntelService;
  source_type: string;
  has_api_key: boolean;
  config: ExternalIntelConfig;
  daily_quota: ExternalIntelQuota | null;
  status: string;
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: 'running' | 'success' | 'partial' | 'failed' | null;
  last_sync_message: string | null;
  record_count: number;
  created_date: string | null;
}

export interface ExternalIntelState {
  ready: boolean;
  service: ExternalIntelService;
  source_type: string;
  label: string;
  requires_api_key: boolean;
  has_api_key: boolean;
  configured: boolean;
  daily_quota: ExternalIntelQuota | null;
  feeds: ExternalIntelFeedOption[] | null;
  connection: ExternalIntelConnection | null;
}

export interface ExternalIntelSavePayload {
  api_key?: string;
  config: ExternalIntelConfig;
}

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  ...OPT,
});

export const externalIntelApi = {
  state: (service: ExternalIntelService): Promise<ExternalIntelState> =>
    request(`/external-intel/${service}`, FRESH),
  saveConfig: (service: ExternalIntelService, body: ExternalIntelSavePayload): Promise<ExternalIntelState> =>
    request(`/external-intel/${service}`, json('PUT', body)),
  clearCredentials: (service: ExternalIntelService): Promise<ExternalIntelState> =>
    request(`/external-intel/${service}/credentials`, json('DELETE')),
  sync: (service: ExternalIntelService): Promise<ExternalIntelState> =>
    request(`/external-intel/${service}/sync`, json('POST')),
  disconnect: (service: ExternalIntelService): Promise<{ deleted: boolean }> =>
    request(`/external-intel/${service}`, json('DELETE')),
  worldBankIndicators: (search?: string): Promise<{ indicators: WorldBankIndicator[] }> => {
    const q = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return request(`/external-intel/worldbank/indicators${q}`, FRESH);
  },
};
