import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  roots: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  test: vi.fn(),
  sync: vi.fn(),
}));

vi.mock('../src/api/storageConnectors', () => ({ storageConnectorsApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import S3Connector from '../src/components/workspace/DatabaseConnector/S3Connector';
import LocalFsConnector from '../src/components/workspace/DatabaseConnector/LocalFsConnector';

const s3Conn = (o = {}) => ({
  id: 's1',
  service: 's3' as const,
  name: 'Docs Bucket',
  config: {
    bucket: 'acme-docs',
    region: 'us-east-1',
    prefix: 'policies',
    endpoint: null,
    access_key_id: 'AKIAEXAMPLE',
    has_secret: true,
  },
  status: 'connected' as const,
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 14,
  created_date: null,
  ...o,
});

const fsConn = (o = {}) => ({
  id: 'l1',
  service: 'localfs' as const,
  name: 'Policies Folder',
  config: { root: 'corp', subpath: 'policies' },
  status: 'connected' as const,
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 8,
  created_date: null,
  ...o,
});

describe('Storage Connectors screens', () => {
  beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()));

  it('S3Connector handles empty state, error retry, and migration_pending', async () => {
    api.list.mockResolvedValueOnce({ connections: [] });
    const { unmount } = render(<S3Connector />);
    expect(await screen.findByText('No S3 connections yet')).toBeInTheDocument();
    unmount();

    api.list.mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce({ connections: [s3Conn()] });
    const { unmount: unmount2 } = render(<S3Connector />);
    expect(await screen.findByText('network down')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Docs Bucket')).toBeInTheDocument();
    unmount2();

    api.list.mockRejectedValueOnce(
      new ApiError('pending', {
        status: 409,
        statusText: '',
        url: '',
        method: 'GET',
        responseText: '',
        responseJson: { error: 'migration_pending', message: 'pending' },
      }),
    );
    render(<S3Connector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });

  it('S3Connector masks secret by default, toggles visibility, tests, and omits secret on subsequent save', async () => {
    api.list.mockResolvedValue({ connections: [] });
    api.create.mockResolvedValue({ connection: s3Conn() });
    api.update.mockResolvedValue({ connection: s3Conn() });
    api.test.mockResolvedValue({
      ok: true,
      status: 200,
      object_count_in_page: 2,
      sample: [
        { key: 'policies/leave.txt', name: 'leave.txt', size: 1024, last_modified: '2026-02-01T00:00:00Z', text_eligible: true },
      ],
    });

    render(<S3Connector />);
    fireEvent.click(await screen.findByRole('button', { name: /Add S3 connection/ }));

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Docs Bucket' } });
    fireEvent.change(screen.getByLabelText('Bucket'), { target: { value: 'acme-docs' } });
    fireEvent.change(screen.getByLabelText(/^Region/), { target: { value: 'us-east-1' } });
    fireEvent.change(screen.getByLabelText('Access Key ID'), { target: { value: 'AKIAEXAMPLE' } });

    const secretInput = screen.getByLabelText('Secret Access Key') as HTMLInputElement;
    expect(secretInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secretInput.type).toBe('text');
    fireEvent.change(secretInput, { target: { value: 'super-secret-key' } });

    fireEvent.click(screen.getByRole('button', { name: /Test connection/ }));
    const sampleTable = await screen.findByRole('table', { name: 'Sample S3 objects' });
    expect(within(sampleTable).getByText('policies/leave.txt')).toBeInTheDocument();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ secret_access_key: 'super-secret-key' }));

    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(api.update).toHaveBeenCalled());
    const [, body] = api.update.mock.calls[0];
    expect(body.secret_access_key).toBeUndefined();
  });

  it('S3Connector deletes only after ConfirmDialog confirmation', async () => {
    api.list.mockResolvedValue({ connections: [s3Conn()] });
    api.remove.mockResolvedValue({ deleted: true });

    render(<S3Connector />);
    fireEvent.click(await screen.findByRole('button', { name: /Delete/ }));
    expect(api.remove).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('s1'));
  });

  it('LocalFsConnector loads allowed roots, creates and tests a folder, syncs, and deletes with confirmation', async () => {
    api.list.mockResolvedValue({ connections: [] });
    api.roots.mockResolvedValue({ roots: [{ name: 'corp', exists: true, readable: true, available: true }] });
    api.create.mockResolvedValue({ connection: fsConn() });
    api.update.mockResolvedValue({ connection: fsConn() });
    api.test.mockResolvedValue({
      ok: true,
      file_count_in_sample: 1,
      skipped_symlinks: 0,
      sample: [{ path: 'memo.md', name: 'memo.md', size: 256, last_modified: '2026-02-01T00:00:00Z', text_eligible: true }],
    });
    api.sync.mockResolvedValue({ connection: fsConn({ status: 'syncing', last_sync_status: 'running' }) });
    api.remove.mockResolvedValue({ deleted: true });

    render(<LocalFsConnector />);
    expect(await screen.findByText('No local folder connections yet')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add folder connection/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Policies Folder' } });
    fireEvent.change(screen.getByLabelText(/^Relative subpath/), { target: { value: 'policies' } });
    fireEvent.click(screen.getByRole('button', { name: /Test folder/ }));

    const sampleTable = await screen.findByRole('table', { name: 'Sample local files' });
    expect(within(sampleTable).getByText('memo.md')).toBeInTheDocument();
    expect(api.create).toHaveBeenCalledWith({
      service: 'localfs',
      name: 'Policies Folder',
      root: 'corp',
      subpath: 'policies',
    });

    api.list.mockResolvedValue({ connections: [fsConn()] });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Policies Folder')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('l1'));

    fireEvent.click(screen.getByRole('button', { name: /Delete/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('l1'));
  });
});
