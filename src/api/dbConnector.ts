import { request } from './client.js';

/**
 * Database Connector client. Every call passes camelAliases:false: this
 * contract is snake_case throughout, and mapping.tables is keyed by the
 * customer's table names, where an added camelCase alias would be a phantom
 * table. Never log or persist request bodies here — they can hold credentials.
 */

export type SslMode = 'disabled' | 'preferred' | 'required' | 'verify';
export type ConnectionStatus = 'connected' | 'untested' | 'failed' | 'credentials_invalid' | 'unreachable' | 'disconnected';
export type MappingStatus = 'none' | 'draft' | 'approved' | 'needs_review';
export type ColumnCategory = 'integer' | 'decimal' | 'string' | 'datetime' | 'date' | 'boolean' | 'binary' | 'other';

export interface DriverInfo {
  driver: string; label: string; default_port: number | null; uses_schema: boolean;
  is_file: boolean; available: boolean; unavailable_reason: string | null;
}

export interface ConnectionOptions { ssl_mode?: SslMode; ssl_ca?: string; connect_timeout?: number; charset?: string; application_name?: string }

export interface ConnectionInput {
  name?: string; driver: string; host: string; port: number | null; database: string;
  schema?: string; username: string; password: string; options?: ConnectionOptions;
}

export interface SourceOrgSummary { name: string; value: string; table: string }

export interface DbConnection {
  id: string; name: string; driver: string; host_label: string; host: string; port: number | null;
  database: string; schema: string | null; username_hint: string | null; options: ConnectionOptions | null;
  has_credentials: boolean; status: ConnectionStatus; status_message: string | null;
  last_tested_at: string | null; schema_discovered_at: string | null; mapping_status: MappingStatus;
  mapped_tables: number; mapping_mode: string | null; source_organization: SourceOrgSummary | null;
  approved_at: string | null; sync_enabled: boolean; last_sync_at: string | null; last_sync_status: string | null;
  record_count: number; brain_organization_id: string | null; created_date: string | null;
}

export interface TestResult { ok: boolean; driver?: string; read_only_session?: boolean; table_count?: number; warnings?: string[]; message?: string }

export interface SchemaColumn { name: string; type: string; category: ColumnCategory; nullable: boolean }
export interface ForeignKey { name: string; columns: string[]; ref_table: string; ref_columns: string[] }
export interface TenantColumn { column: string; category: string; confidence: 'high' | 'medium'; reason: string; ref_table: string | null }
export interface SchemaTable {
  name: string; type: 'table' | 'view'; columns: SchemaColumn[]; primary_key: string[];
  foreign_keys: ForeignKey[]; tenant_columns: TenantColumn[]; sensitive_columns: string[];
}
export interface OrgTableCandidate { table: string; pk_column: string; name_column: string; score: number; reasons: string[] }
export interface SchemaResponse {
  schema_changed?: boolean | null; table_count: number; tables: SchemaTable[];
  organization_tables: OrgTableCandidate[]; fingerprint: string;
}

export interface OrgRow { value: string; name: string; similar_name_count: number }
export interface OrganizationsResponse { table: string; pk_column: string; name_column: string; organizations: OrgRow[]; truncated: boolean }
export interface RelatedCount { table: string; column: string; rows: number | null }

export type Domain = 'generic' | 'students' | 'teachers' | 'staff' | 'attendance' | 'fees' | 'academic' | 'departments' | 'hr' | 'operations';
export type FieldKey = 'subject' | 'measure' | 'state' | 'category' | 'timestamp' | 'owner' | 'quantity';
export type ScopeType = 'column' | 'parent' | 'reference' | 'single_tenant';

export interface TableScope {
  type: ScopeType; column?: string; value?: string; value_confirmed?: boolean;
  parent_table?: string; child_columns?: string[]; parent_columns?: string[]; approved?: boolean; note?: string;
}
export interface TableMapping {
  enabled: boolean; domain: Domain; key_columns: string[]; columns: string[];
  fields: Partial<Record<FieldKey, string>>; watermark_column?: string | null; scope?: TableScope;
}
export interface UserRelationship { child_table: string; child_columns: string[]; parent_table: string; parent_columns: string[]; confirmed: boolean }
export interface Mapping {
  mode: 'multi_tenant' | 'single_tenant'; single_tenant_confirmed: boolean;
  source_organization?: { table: string; pk_column: string; value: string; name_column: string };
  tables: Record<string, TableMapping>; relationships: UserRelationship[];
}

export interface Issue { code: string; table?: string | null; message: string }
export interface Validation { valid: boolean; errors: Issue[]; warnings: Issue[] }

export interface PreviewTable {
  table: string; domain: string; filter: string; scope_type: string; count: number | null; columns: string[];
  excluded_columns: string[]; sample: Record<string, unknown>[]; warnings: { code: string; message: string }[];
  errors: { code: string; message: string }[]; sync_mode: 'incremental' | 'full_refresh';
}
export interface PreviewResponse {
  mapping_hash: string; validation: Validation;
  source_organization: { mode: string; table?: string; pk_column?: string; value?: string; name?: string; label?: string } | null;
  tables: PreviewTable[]; errors: Issue[]; warnings: Issue[]; approvable: boolean;
}

export interface TableRunDetail {
  table: string; dataset?: string; mode?: string; status?: string; read?: number; imported?: number;
  updated?: number; skipped?: number; errors?: number; truncated?: boolean; message?: string | null;
}
export type RunStatus = 'queued' | 'running' | 'success' | 'partial' | 'failed' | 'blocked';
export interface SyncRun {
  id: string; status: RunStatus; trigger_type: string; source_org_label: string | null; source_org_value: string | null;
  tables_detail: TableRunDetail[]; records_imported: number; records_updated: number; records_skipped: number;
  error_count: number; error_message: string | null; started_at: string | null; finished_at: string | null;
  duration_ms: number | null; created_date: string | null;
}

const OPT = { camelAliases: false } as const;
const json = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body), ...OPT });
const q = (params: Record<string, string | undefined>) => {
  const s = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v) s.set(k, v); });
  const out = s.toString();
  return out ? `?${out}` : '';
};
const c = (id: string) => `/db-connections/${encodeURIComponent(id)}`;

export const dbConnectorApi = {
  drivers: (): Promise<{ drivers: DriverInfo[] }> => request('/db-connectors/drivers', { ...OPT }),
  context: (): Promise<{ organization: { id: string; name: string } }> => request('/db-connectors/context', { ...OPT }),
  testInput: (input: ConnectionInput): Promise<TestResult> => request('/db-connectors/test', json('POST', input)),
  list: (): Promise<{ connections: DbConnection[] }> => request('/db-connections', { ...OPT, cacheTtlMs: 0 }),
  create: (input: ConnectionInput): Promise<{ connection: DbConnection; test: TestResult }> => request('/db-connections', json('POST', input)),
  update: (id: string, patch: Partial<ConnectionInput>): Promise<{ connection: DbConnection }> => request(c(id), json('PATCH', patch)),
  remove: (id: string): Promise<{ disconnected: boolean }> => request(c(id), json('DELETE')),
  test: (id: string): Promise<TestResult> => request(`${c(id)}/test`, json('POST')),
  discover: (id: string): Promise<SchemaResponse> => request(`${c(id)}/discover`, json('POST')),
  schema: (id: string): Promise<SchemaResponse> => request(`${c(id)}/schema`, { ...OPT, cacheTtlMs: 0 }),
  organizations: (id: string, p: { table: string; pk_column: string; name_column: string; search?: string }): Promise<OrganizationsResponse> =>
    request(`${c(id)}/organizations${q(p)}`, { ...OPT, cacheTtlMs: 0 }),
  related: (id: string, value: string): Promise<{ related: RelatedCount[] }> =>
    request(`${c(id)}/organizations/related${q({ value })}`, { ...OPT, cacheTtlMs: 0 }),
  getMapping: (id: string): Promise<{ mapping: Mapping | null; mapping_status: MappingStatus; mapping_hash: string | null; approved_at: string | null; approved_by: string | null }> =>
    request(`${c(id)}/mapping`, { ...OPT, cacheTtlMs: 0 }),
  saveMapping: (id: string, mapping: Mapping): Promise<{ mapping: Mapping; validation: Validation; mapping_hash: string }> =>
    request(`${c(id)}/mapping`, json('PUT', { mapping })),
  validate: (id: string): Promise<{ validation: Validation; mapping_hash: string }> => request(`${c(id)}/mapping/validate`, json('POST')),
  preview: (id: string): Promise<PreviewResponse> => request(`${c(id)}/preview`, json('POST')),
  approve: (id: string, mapping_hash: string): Promise<{ connection: DbConnection }> => request(`${c(id)}/approve`, json('POST', { confirm: true, mapping_hash })),
  sync: (id: string): Promise<{ run: SyncRun }> => request(`${c(id)}/sync`, json('POST')),
  schedule: (id: string, enabled: boolean): Promise<{ connection: DbConnection }> => request(`${c(id)}/schedule`, json('PATCH', { enabled })),
  syncRuns: (id: string): Promise<{ runs: SyncRun[] }> => request(`${c(id)}/sync-runs`, { ...OPT, cacheTtlMs: 0 }),
};
