import { request } from './client.js';

/** Group 3 CRM connectors (Salesforce, HubSpot, Zoho CRM). snake_case contract; secrets & tokens never reach the browser. */
export type CrmServiceId = 'salesforce' | 'hubspot' | 'zohocrm';
export type CrmStatus = 'connected' | 'syncing' | 'reauthorize' | 'error';
export type CrmDays = 30 | 90 | 180 | 365;
export type SalesforceEnv = 'login' | 'test';
export type ZohoDc = 'com' | 'in' | 'eu' | 'com.au' | 'jp' | 'ca' | 'sa';

export interface CrmConnection {
  id: string;
  service: CrmServiceId;
  instance_url: string | null;
  account_email: string | null;
  account_name: string | null;
  scope: { objects?: string[]; days_back?: number } | null;
  status: CrmStatus;
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: string | null;
  last_sync_message: string | null;
  record_count: number | null;
  created_date: string | null;
}

export interface CrmCredentials {
  source: 'app' | null;
  client_id: string | null;
  options: { env?: SalesforceEnv; dc?: ZohoDc };
  can_save: boolean;
}

export interface CrmServiceState {
  configured: boolean;
  credentials: CrmCredentials;
  connection: CrmConnection | null;
}

export interface CrmState {
  ready: boolean;
  redirect_uri: string;
  services: Record<CrmServiceId, CrmServiceState>;
}

export interface CrmCredentialsBody {
  client_id: string;
  client_secret: string;
  env?: SalesforceEnv;
  dc?: ZohoDc;
}

export interface CrmScopeBody {
  objects: string[];
  days_back: CrmDays;
}

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  ...OPT,
});

export const crmApi = {
  state: (): Promise<CrmState> => request('/crm', FRESH),
  saveCredentials: (service: CrmServiceId, body: CrmCredentialsBody): Promise<CrmState> =>
    request(`/crm/${service}/credentials`, json('PUT', body)),
  clearCredentials: (service: CrmServiceId): Promise<CrmState> =>
    request(`/crm/${service}/credentials`, json('DELETE')),
  connect: (service: CrmServiceId): Promise<{ url: string }> =>
    request(`/crm/${service}/connect`, json('POST')),
  setScope: (service: CrmServiceId, body: CrmScopeBody): Promise<{ connection: CrmConnection }> =>
    request(`/crm/${service}/scope`, json('PUT', body)),
  sync: (service: CrmServiceId): Promise<{ connection: CrmConnection }> =>
    request(`/crm/${service}/sync`, json('POST')),
  disconnect: (service: CrmServiceId): Promise<unknown> =>
    request(`/crm/${service}`, json('DELETE')),
};
