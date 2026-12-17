import { request } from './client.js';

/** Group 6 Analytics Connectors (Snowflake, Google BigQuery, Power BI, Tableau). snake_case contract; secrets are write-only. */
export type AnalyticsServiceName = 'snowflake' | 'bigquery' | 'powerbi' | 'tableau';
export type AnalyticsAuthType = 'pat' | 'key_pair' | 'service_account' | 'oauth';
export type AnalyticsConnectionStatus = 'untested' | 'connected' | 'syncing' | 'reauthorize' | 'error';

export interface AnalyticsColumnMap {
  external_ref?: string;
  subject_ref?: string;
  measure?: string;
  measure_unit?: string;
  quantity?: string;
  evidence_timestamp?: string;
  owner?: string;
  category?: string;
  state?: string;
  title?: string;
}

export interface AnalyticsConfig {
  // Snowflake
  role?: string;
  warehouse?: string;
  database?: string;
  schema?: string;
  // Shared Snowflake / BigQuery
  dataset?: string;
  table?: string;
  watermark_column?: string;
  column_map?: AnalyticsColumnMap;
  // Power BI
  client_id?: string;
  directory?: string;
  workspace_ids?: string[];
  oauth_connected?: boolean;
  // Tableau
  token_name?: string;
  site_content_url?: string;
  api_version?: string;
}

export interface AnalyticsConnection {
  id: string;
  service: AnalyticsServiceName;
  name: string;
  account_or_url: string;
  auth_type: AnalyticsAuthType;
  has_secret: boolean;
  config: AnalyticsConfig;
  status: AnalyticsConnectionStatus;
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: 'running' | 'success' | 'partial' | 'failed' | null;
  last_sync_message: string | null;
  record_count: number;
  created_date: string | null;
}

export interface AnalyticsConnectionInput {
  name: string;
  account_or_url?: string;
  auth_type?: AnalyticsAuthType;
  secret?: string;
  config?: AnalyticsConfig;
}

export interface AnalyticsListResponse {
  connections: AnalyticsConnection[];
  redirect_uri?: string;
  has_ms_settings?: boolean;
}

export interface AnalyticsSummaryResponse {
  ready: boolean;
  connections: AnalyticsConnection[];
}

export interface AnalyticsTestResult {
  ok: boolean;
  status?: number | null;
  error?: string;
  message?: string;
  account?: string;
  project_id?: string;
  dataset_count?: number;
  workspace_count?: number;
  site_id?: string;
  site_content_url?: string;
  project_count?: number;
  sample: Array<Record<string, unknown>>;
}

export interface AnalyticsDiscoverColumn {
  name: string;
  data_type: string;
  nullable: boolean;
}

export interface AnalyticsDiscoverTable {
  database?: string;
  schema?: string;
  dataset?: string;
  name: string;
  type: string;
}

export interface AnalyticsDiscoverResult {
  tables?: AnalyticsDiscoverTable[];
  columns?: AnalyticsDiscoverColumn[];
  datasets?: string[];
  project_id?: string;
  workspaces?: Array<{ id: string; name: string; type: string; state: string; is_read_only: boolean }>;
  site_id?: string;
  site_content_url?: string;
  projects?: Array<{ id: string; name: string; updated_at: string }>;
  workbooks?: Array<{ id: string; name: string; project: string; owner: string; updated_at: string }>;
  views?: Array<{ id: string; name: string; workbook: string; owner: string; updated_at: string }>;
  datasources?: Array<{ id: string; name: string; type: string; owner: string; updated_at: string }>;
}

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  ...OPT,
});

export const analyticsConnectorsApi = {
  summary: (): Promise<AnalyticsSummaryResponse> =>
    request('/analytics-connectors/summary', FRESH),
  list: (service: AnalyticsServiceName): Promise<AnalyticsListResponse> =>
    request(`/analytics-connectors/${service}`, FRESH),
  create: (service: AnalyticsServiceName, input: AnalyticsConnectionInput): Promise<{ connection: AnalyticsConnection }> =>
    request(`/analytics-connectors/${service}`, json('POST', input)),
  update: (service: AnalyticsServiceName, id: string, input: Partial<AnalyticsConnectionInput>): Promise<{ connection: AnalyticsConnection }> =>
    request(`/analytics-connectors/${service}/${id}`, json('PUT', input)),
  remove: (service: AnalyticsServiceName, id: string): Promise<{ deleted: boolean }> =>
    request(`/analytics-connectors/${service}/${id}`, json('DELETE')),
  test: (service: AnalyticsServiceName, id: string): Promise<AnalyticsTestResult> =>
    request(`/analytics-connectors/${service}/${id}/test`, json('POST')),
  discover: (
    service: AnalyticsServiceName,
    id: string,
    params: { schema?: string; dataset?: string; table?: string } = {},
  ): Promise<AnalyticsDiscoverResult> => {
    const q = new URLSearchParams();
    if (params.schema) q.set('schema', params.schema);
    if (params.dataset) q.set('dataset', params.dataset);
    if (params.table) q.set('table', params.table);
    const qs = q.toString();
    return request(`/analytics-connectors/${service}/${id}/discover${qs ? `?${qs}` : ''}`, FRESH);
  },
  sync: (service: AnalyticsServiceName, id: string): Promise<{ connection: AnalyticsConnection }> =>
    request(`/analytics-connectors/${service}/${id}/sync`, json('POST')),
  powerbiConnect: (body: {
    connection_id?: string;
    name?: string;
    client_id?: string;
    client_secret?: string;
    directory?: string;
  } = {}): Promise<{ url: string; connection: AnalyticsConnection }> =>
    request('/analytics-connectors/powerbi/connect', json('POST', body)),
};
