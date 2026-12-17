import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  test: vi.fn(),
  discover: vi.fn(),
  repos: vi.fn(),
  sync: vi.fn(),
  rotateWebhook: vi.fn(),
}));

vi.mock('../src/api/catalogLineageGithub', () => ({ clgApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import DataCatalogConnector from '../src/components/workspace/DatabaseConnector/DataCatalogConnector';
import LineageConnector from '../src/components/workspace/DatabaseConnector/LineageConnector';
import GitHubConnector from '../src/components/workspace/DatabaseConnector/GitHubConnector';

const makeConn = (over = {}) => ({
  id: 'c1',
  service: 'atlan',
  name: 'Atlan Prod',
  base_url: 'https://acme.atlan.com',
  has_secret: true,
  config: {},
  webhook_enabled: false,
  webhook_url: null,
  status: 'connected',
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 14,
  created_date: null,
  ...over,
});

describe('Group 7 Catalog, Lineage & GitHub Connectors', () => {
  beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()));

  it('DataCatalogConnector renders empty state, pending migration, and creates/tests Atlan', async () => {
    api.list.mockRejectedValueOnce(
      new ApiError('x', { status: 409, statusText: '', url: '', method: 'GET', responseText: '', responseJson: { error: 'migration_pending', message: 'pending' } }),
    );
    const { unmount } = render(<DataCatalogConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
    unmount();

    api.list.mockResolvedValue({ connections: [] });
    api.create.mockResolvedValue({ connection: makeConn({ has_secret: true }) });
    api.test.mockResolvedValue({ ok: true, status: 200, total_found: 2, sample: [{ name: 'orders', qualified_name: 'db.orders', state: 'VERIFIED' }] });
    api.update.mockResolvedValue({ connection: makeConn() });

    render(<DataCatalogConnector />);
    expect(await screen.findByText('No data catalog connections yet')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add catalog connection/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Atlan Prod' } });
    fireEvent.change(screen.getByLabelText(/Atlan Tenant URL/), { target: { value: 'https://acme.atlan.com' } });

    const secretInput = screen.getByLabelText('API token') as HTMLInputElement;
    expect(secretInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secretInput.type).toBe('text');
    fireEvent.change(secretInput, { target: { value: 'atlan_tok_123' } });

    fireEvent.click(screen.getByRole('button', { name: /Test connection/ }));
    expect(await screen.findByText('orders')).toBeInTheDocument();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ service: 'atlan', secret: 'atlan_tok_123' }));

    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(api.update).toHaveBeenCalled());
    const [, body] = api.update.mock.calls[0];
    expect(body.secret).toBeUndefined();
  });

  it('LineageConnector reveals OpenLineage webhook secret once on create and rotate', async () => {
    const olConn = makeConn({
      id: 'ol1',
      service: 'openlineage',
      name: 'Airflow OL',
      base_url: null,
      has_secret: false,
      webhook_enabled: true,
      webhook_url: 'https://eb.example/api/v1/webhooks/openlineage/ol1',
    });
    api.list.mockResolvedValueOnce({ connections: [] }).mockResolvedValue({ connections: [olConn] });
    api.create.mockResolvedValue({
      connection: olConn,
      webhook: { url: 'https://eb.example/api/v1/webhooks/openlineage/ol1', secret: 'olsec_first', shown_once: true },
    });
    api.rotateWebhook.mockResolvedValue({
      connection: olConn,
      webhook: { url: 'https://eb.example/api/v1/webhooks/openlineage/ol1', secret: 'olsec_rotated', shown_once: true },
    });

    render(<LineageConnector />);
    fireEvent.click(await screen.findByRole('button', { name: /Add lineage connection/ }));
    fireEvent.click(screen.getByRole('button', { name: /OpenLineage/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Airflow OL' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));

    expect(await screen.findByText('olsec_first')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'I have saved the secret' }));
    await waitFor(() => expect(screen.queryByText('olsec_first')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Rotate secret/ }));
    expect(await screen.findByText('olsec_rotated')).toBeInTheDocument();
  });

  it('GitHubConnector discovers repos, enforces 20-repo cap, and confirms delete', async () => {
    const ghConn = makeConn({ id: 'g1', service: 'github', name: 'Eng GitHub', base_url: 'https://api.github.com', config: { repos: ['acme/api', 'acme/web'] } });
    api.list.mockResolvedValueOnce({ connections: [] }).mockResolvedValue({ connections: [ghConn] });
    api.create.mockResolvedValue({ connection: ghConn });
    api.test.mockResolvedValue({ ok: true, status: 200, sample: [] });
    const extraRepos = Array.from({ length: 19 }, (_, i) => ({
      full_name: `acme/extra-${i + 1}`,
      name: `extra-${i + 1}`,
      private: false,
      default_branch: 'main',
      updated_at: '2026-12-11T00:00:00Z',
      description: '',
    }));
    api.repos.mockResolvedValue({
      repos: [
        { full_name: 'acme/api', name: 'api', private: true, default_branch: 'main', updated_at: '2026-12-10T00:00:00Z', description: 'API service' },
        { full_name: 'acme/web', name: 'web', private: false, default_branch: 'main', updated_at: '2026-12-11T00:00:00Z', description: 'Web UI' },
        ...extraRepos,
      ],
    });
    api.update.mockResolvedValue({ connection: ghConn });
    api.remove.mockResolvedValue({ deleted: true });

    render(<GitHubConnector />);
    fireEvent.click(await screen.findByRole('button', { name: /Add GitHub connection/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Eng GitHub' } });
    fireEvent.change(screen.getByLabelText('Personal Access Token'), { target: { value: 'github_pat_abc' } });
    fireEvent.click(screen.getByRole('button', { name: /Test & load repositories/ }));

    expect(await screen.findByText('acme/web')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'acme/api' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'acme/web' }));
    for (let i = 1; i <= 18; i++) {
      fireEvent.click(screen.getByRole('checkbox', { name: `acme/extra-${i}` }));
    }
    expect(screen.getByRole('checkbox', { name: 'acme/extra-19' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));

    await waitFor(() => expect(api.update).toHaveBeenCalled());
    expect(api.update.mock.calls[0][1].config.repos).toHaveLength(20);
    expect(api.update.mock.calls[0][1].config.repos.slice(0, 2)).toEqual(['acme/api', 'acme/web']);

    fireEvent.click(await screen.findByRole('button', { name: /Delete/ }));
    expect(api.remove).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('g1'));
  });
});
