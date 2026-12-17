import { request } from './client.js';

/** Enterprise System Connectors (SAP OData, Odoo JSON-RPC, ServiceNow Table API). snake_case contract; secrets are write-only. */
export type EnterpriseService = 'sap' | 'odoo' | 'servicenow';
export type EnterpriseAuthType = 'basic' | 'api_key_header' | 'api_key';

export interface EnterpriseSystemConfig {
  // SAP
  entity_sets?: string[];
  watermark?: string;
  odata_version?: 'v2' | 'v4';
  // Odoo
  database?: string;
  models?: string[];
  // ServiceNow
  tables?: string[];
}

export interface EnterpriseConnection {
  id: string;
  service: EnterpriseService;
  name: string;
  base_url: string;
  auth_type: EnterpriseAuthType;
  auth_header_name: string | null;
  username: string | null;
  has_secret: boolean;
  config: EnterpriseSystemConfig;
  status: 'untested' | 'connected' | 'error';
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: 'running' | 'success' | 'partial' | 'failed' | null;
  last_sync_message: string | null;
  record_count: number;
  created_date: string | null;
}

/** Write-only `secret`; omit it on update to retain the stored encrypted credential. */
export interface EnterpriseConnectionInput {
  name: string;
  base_url: string;
  auth_type: EnterpriseAuthType;
  auth_header_name?: string;
  username?: string;
  secret?: string;
  config: EnterpriseSystemConfig;
}

export interface SapEntitySetMeta {
  name: string;
  entity_type: string;
  keys: string[];
  properties: Array<{ name: string; type: string; is_date: boolean }>;
  date_properties: string[];
}

export interface AllowListedSchemaItem {
  name: string;
  label: string;
  fields: string[];
}

export interface SapDiscoveryResult {
  odata_version: 'v2' | 'v4';
  entity_sets: SapEntitySetMeta[];
}

export interface OdooDiscoveryResult {
  uid: number;
  models: AllowListedSchemaItem[];
}

export interface ServiceNowDiscoveryResult {
  tables: AllowListedSchemaItem[];
}

export type EnterpriseDiscoveryResult = SapDiscoveryResult | OdooDiscoveryResult | ServiceNowDiscoveryResult;

export interface EnterpriseTestResult {
  ok: boolean;
  status: number | null;
  error?: string;
  message?: string;
  odata_version?: 'v2' | 'v4';
  entity_set_count?: number;
  model?: string;
  table?: string;
  sample: Array<Record<string, string>>;
}

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  ...OPT,
});

export const enterpriseSystemsApi = {
  list: (service: EnterpriseService): Promise<{ connections: EnterpriseConnection[] }> =>
    request(`/enterprise-systems/${service}`, FRESH),
  create: (service: EnterpriseService, input: EnterpriseConnectionInput): Promise<{ connection: EnterpriseConnection }> =>
    request(`/enterprise-systems/${service}`, json('POST', input)),
  update: (
    service: EnterpriseService,
    id: string,
    input: Partial<EnterpriseConnectionInput>,
  ): Promise<{ connection: EnterpriseConnection }> =>
    request(`/enterprise-systems/${service}/${id}`, json('PUT', input)),
  remove: (service: EnterpriseService, id: string): Promise<{ deleted: boolean }> =>
    request(`/enterprise-systems/${service}/${id}`, json('DELETE')),
  test: (service: EnterpriseService, id: string): Promise<EnterpriseTestResult> =>
    request(`/enterprise-systems/${service}/${id}/test`, json('POST')),
  discover: (service: EnterpriseService, id: string): Promise<EnterpriseDiscoveryResult> =>
    request(`/enterprise-systems/${service}/${id}/discover`, FRESH),
  sync: (service: EnterpriseService, id: string): Promise<{ connection: EnterpriseConnection; run: { id: string } }> =>
    request(`/enterprise-systems/${service}/${id}/sync`, json('POST')),
};
