import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';

const api = vi.hoisted(() => ({
  summary: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  test: vi.fn(),
  discover: vi.fn(),
  sync: vi.fn(),
  powerbiConnect: vi.fn(),
}));

vi.mock('../src/api/analyticsConnectors', () => ({ analyticsConnectorsApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import SnowflakeConnector from '../src/components/workspace/DatabaseConnector/SnowflakeConnector';
import BigQueryConnector from '../src/components/workspace/DatabaseConnector/BigQueryConnector';
import PowerBiConnector from '../src/components/workspace/DatabaseConnector/PowerBiConnector';
import TableauConnector from '../src/components/workspace/DatabaseConnector/TableauConnector';

const sfConn = (o = {}) => ({
  id: 'sf1',
  service: 'snowflake' as const,
  name: 'Finance DW',
  account_or_url: 'xy12345.us-east-1',
  auth_type: 'pat' as const,
  has_secret: true,
  config: {
    role: 'BRAIN_RO',
    warehouse: 'ANALYTICS_WH',
    schema: 'PUBLIC',
    table: 'KPI_FACTS',
    column_map: { external_ref: 'ROW_ID', subject_ref: 'DEPT' },
  },
  status: 'connected' as const,
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 42,
  created_date: null,
  ...o,
});

const bqConn = (o = {}) => ({
  id: 'bq1',
  service: 'bigquery' as const,
  name: 'GCP Analytics',
  account_or_url: 'acme-gcp-prod',
  auth_type: 'service_account' as const,
  has_secret: true,
  config: {
    dataset: 'ops',
    table: 'daily_kpis',
    column_map: { external_ref: 'row_id', subject_ref: 'unit' },
  },
  status: 'connected' as const,
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 18,
  created_date: null,
  ...o,
});

const pbiConn = (o = {}) => ({
  id: 'pbi1',
  service: 'powerbi' as const,
  name: 'Corp Power BI',
  account_or_url: 'https://api.powerbi.com/v1.0/myorg',
  auth_type: 'oauth' as const,
  has_secret: true,
  config: { oauth_connected: true, workspace_ids: [] },
  status: 'connected' as const,
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 12,
  created_date: null,
  ...o,
});

const tabConn = (o = {}) => ({
  id: 'tab1',
  service: 'tableau' as const,
  name: 'Tableau Cloud',
  account_or_url: 'https://10ax.online.tableau.com',
  auth_type: 'pat' as const,
  has_secret: true,
  config: { token_name: 'brain-ro', site_content_url: 'acme', api_version: '3.22' },
  status: 'connected' as const,
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 25,
  created_date: null,
  ...o,
});

describe('Group 6 Analytics Connectors screens', () => {
  beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()));

  it('SnowflakeConnector handles empty state, error retry, and 409 migration_pending', async () => {
    api.list.mockResolvedValueOnce({ connections: [] });
    const { unmount } = render(<SnowflakeConnector />);
    expect(await screen.findByText('No Snowflake connections yet')).toBeInTheDocument();
    unmount();

    api.list.mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce({ connections: [sfConn()] });
    const { unmount: unmount2 } = render(<SnowflakeConnector />);
    expect(await screen.findByText('network down')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Finance DW')).toBeInTheDocument();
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
    render(<SnowflakeConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });

  it('SnowflakeConnector masks secret, toggles visibility, discovers tables/columns, and omits secret on update', async () => {
    api.list.mockResolvedValue({ connections: [] });
    api.create.mockResolvedValue({ connection: sfConn({ config: { role: 'BRAIN_RO', warehouse: 'ANALYTICS_WH' } }) });
    api.update.mockResolvedValue({ connection: sfConn() });
    api.discover.mockResolvedValue({
      tables: [{ database: 'DW', schema: 'PUBLIC', name: 'KPI_FACTS', type: 'BASE TABLE' }],
      columns: [
        { name: 'ROW_ID', data_type: 'TEXT', nullable: false },
        { name: 'DEPT', data_type: 'TEXT', nullable: false },
      ],
    });

    render(<SnowflakeConnector />);
    fireEvent.click(await screen.findByRole('button', { name: /Add Snowflake connection/ }));

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Finance DW' } });
    fireEvent.change(screen.getByLabelText(/^Account identifier/), { target: { value: 'xy12345.us-east-1' } });
    fireEvent.change(screen.getByLabelText(/^Read-only role/), { target: { value: 'BRAIN_RO' } });
    fireEvent.change(screen.getByLabelText('Warehouse'), { target: { value: 'ANALYTICS_WH' } });

    const secretInput = screen.getByLabelText('Programmatic Access Token') as HTMLInputElement;
    expect(secretInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secretInput.type).toBe('text');
    fireEvent.change(secretInput, { target: { value: 'sf_pat_123' } });

    fireEvent.click(screen.getByRole('button', { name: /Discover tables/ }));
    expect(await screen.findByRole('option', { name: 'PUBLIC.KPI_FACTS (BASE TABLE)' })).toBeInTheDocument();
    expect(api.create).toHaveBeenCalledWith('snowflake', expect.objectContaining({ secret: 'sf_pat_123' }));

    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(api.update).toHaveBeenCalled());
    const [, , body] = api.update.mock.calls[0];
    expect(body.secret).toBeUndefined();
  });

  it('BigQueryConnector creates, tests, syncs, and deletes after ConfirmDialog confirmation', async () => {
    api.list.mockResolvedValue({ connections: [bqConn()] });
    api.test.mockResolvedValue({ ok: true, project_id: 'acme-gcp-prod', dataset_count: 3, sample: [] });
    api.sync.mockResolvedValue({ connection: bqConn({ status: 'syncing', last_sync_status: 'running' }) });
    api.remove.mockResolvedValue({ deleted: true });

    render(<BigQueryConnector />);
    expect(await screen.findByText('GCP Analytics')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Test/ }));
    await waitFor(() => expect(api.test).toHaveBeenCalledWith('bigquery', 'bq1'));

    fireEvent.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('bigquery', 'bq1'));

    fireEvent.click(screen.getByRole('button', { name: /Delete/ }));
    expect(api.remove).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('bigquery', 'bq1'));
  });

  it('PowerBiConnector handles OAuth callback notice and metadata sync', async () => {
    api.list.mockResolvedValue({
      connections: [pbiConn()],
      redirect_uri: 'http://localhost:8000/api/v1/analytics-connectors/powerbi/callback',
      has_ms_settings: true,
    });
    api.sync.mockResolvedValue({ connection: pbiConn({ status: 'syncing', last_sync_status: 'running' }) });

    render(<PowerBiConnector callback={{ status: 'error', reason: 'bad_state' }} />);
    expect(await screen.findByText(/Power BI sign-in link expired/)).toBeInTheDocument();
    expect(screen.getByText('Corp Power BI')).toBeInTheDocument();
    expect(screen.getByText('Metadata only')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('powerbi', 'pbi1'));
  });

  it('TableauConnector renders connections, tests PAT sign-in, and syncs metadata', async () => {
    api.list.mockResolvedValue({ connections: [tabConn()] });
    api.test.mockResolvedValue({ ok: true, site_id: 's1', site_content_url: 'acme', project_count: 4, sample: [] });
    api.sync.mockResolvedValue({ connection: tabConn({ status: 'syncing', last_sync_status: 'running' }) });

    render(<TableauConnector />);
    expect(await screen.findByText('Tableau Cloud')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Test/ }));
    await waitFor(() => expect(api.test).toHaveBeenCalledWith('tableau', 'tab1'));

    fireEvent.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('tableau', 'tab1'));
  });
});
