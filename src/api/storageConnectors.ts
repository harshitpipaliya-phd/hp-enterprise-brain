import { request } from './client.js';

/** Storage connectors (Amazon S3 and Local File System). snake_case contract; S3 secret_access_key is write-only. */
export type StorageService = 's3' | 'localfs';
export type StorageStatus = 'untested' | 'connected' | 'syncing' | 'error';

export interface S3ConfigView {
  bucket: string;
  region: string;
  prefix: string;
  endpoint: string | null;
  access_key_id: string;
  has_secret: boolean;
}

export interface LocalFsConfigView {
  root: string;
  subpath: string;
}

export interface StorageConnection<C = S3ConfigView | LocalFsConfigView> {
  id: string;
  service: StorageService;
  name: string;
  config: C;
  status: StorageStatus;
  status_message: string | null;
  last_sync_at: string | null;
  last_sync_status: 'running' | 'success' | 'partial' | 'failed' | null;
  last_sync_message: string | null;
  record_count: number;
  created_date: string | null;
}

export interface S3ConnectionInput {
  service: 's3';
  name: string;
  bucket: string;
  region: string;
  prefix?: string;
  endpoint?: string;
  access_key_id: string;
  secret_access_key?: string;
}

export interface LocalFsConnectionInput {
  service: 'localfs';
  name: string;
  root: string;
  subpath?: string;
}

export interface StorageRoot {
  name: string;
  exists: boolean;
  readable: boolean;
  available: boolean;
}

export interface StorageSampleItem {
  key?: string;
  path?: string;
  name: string;
  size: number;
  last_modified: string;
  text_eligible: boolean;
}

export interface StorageTestResult {
  ok: boolean;
  status?: number | null;
  error?: string;
  message?: string;
  object_count_in_page?: number;
  file_count_in_sample?: number;
  skipped_symlinks?: number;
  sample: StorageSampleItem[];
}

const OPT = { camelAliases: false } as const;
const FRESH = { ...OPT, cacheTtlMs: 0 } as const;
const json = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
  ...OPT,
});

export const storageConnectorsApi = {
  list: (service?: StorageService): Promise<{ connections: StorageConnection[] }> =>
    request(service ? `/storage-connections?service=${service}` : '/storage-connections', FRESH),
  roots: (): Promise<{ roots: StorageRoot[] }> => request('/storage-connections/roots', FRESH),
  create: (input: S3ConnectionInput | LocalFsConnectionInput): Promise<{ connection: StorageConnection }> =>
    request('/storage-connections', json('POST', input)),
  update: (
    id: string,
    input: Partial<S3ConnectionInput | LocalFsConnectionInput>,
  ): Promise<{ connection: StorageConnection }> => request(`/storage-connections/${id}`, json('PUT', input)),
  remove: (id: string): Promise<{ deleted: boolean }> => request(`/storage-connections/${id}`, json('DELETE')),
  test: (id: string): Promise<StorageTestResult> => request(`/storage-connections/${id}/test`, json('POST')),
  sync: (id: string): Promise<{ connection: StorageConnection }> => request(`/storage-connections/${id}/sync`, json('POST')),
};
