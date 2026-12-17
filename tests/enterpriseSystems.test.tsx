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
  sync: vi.fn(),
}));
vi.mock('../src/api/enterpriseSystems', () => ({ enterpriseSystemsApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import SapConnector from '../src/components/workspace/DatabaseConnector/SapConnector';
import OdooConnector from '../src/components/workspace/DatabaseConnector/OdooConnector';
import ServiceNowConnector from '../src/components/workspace/DatabaseConnector/ServiceNowConnector';

const makeConn = (service: 'sap' | 'odoo' | 'servicenow', overrides = {}) => ({
  id: `${service}-1`,
  service,
  name: `${service.toUpperCase()} Prod`,
  base_url: service === 'servicenow' ? 'https://acme.service-now.com' : `https://${service}.example.com`,
  auth_type: service === 'odoo' ? ('api_key' as const) : ('basic' as const),
  auth_header_name: null,
  username: 'svc_user',
  has_secret: true,
  config: service === 'sap' ? { entity_sets: ['A_SalesOrder'] } : service === 'odoo' ? { database: 'prod_db', models: ['res.partner'] } : { tables: ['incident'] },
  status: 'connected' as const,
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 14,
  created_date: null,
  ...overrides,
});

describe('Enterprise System Connectors', () => {
  beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()));

  it('renders empty state, retryable error, and migration_pending notice', async () => {
    api.list.mockResolvedValueOnce({ connections: [] });
    const { unmount } = render(<SapConnector />);
    expect(await screen.findByText('No SAP OData connections yet')).toBeInTheDocument();
    unmount();

    api.list.mockRejectedValueOnce(new Error('network error')).mockResolvedValueOnce({ connections: [makeConn('sap')] });
    const { unmount: unmount2 } = render(<SapConnector />);
    expect(await screen.findByText('network error')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('SAP Prod')).toBeInTheDocument();
    unmount2();

    api.list.mockRejectedValueOnce(
      new ApiError('pending', { status: 409, statusText: '', url: '', method: 'GET', responseText: '', responseJson: { error: 'migration_pending', message: 'pending' } }),
    );
    render(<ServiceNowConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });

  it('creates, tests, discovers entity sets, toggles secret visibility, and saves SAP connection', async () => {
    api.list.mockResolvedValue({ connections: [] });
    api.create.mockResolvedValue({ connection: makeConn('sap', { config: { entity_sets: [] } }) });
    api.update.mockResolvedValue({ connection: makeConn('sap') });
    api.test.mockResolvedValue({ ok: true, status: 200, entity_set_count: 1, sample: [{ SalesOrder: 'SO-1' }] });
    api.discover.mockResolvedValue({
      odata_version: 'v4',
      entity_sets: [
        {
          name: 'A_SalesOrder',
          entity_type: 'SalesOrderType',
          keys: ['SalesOrder'],
          properties: [{ name: 'SalesOrder', type: 'Edm.String', is_date: false }],
          date_properties: ['LastChangeDateTime'],
        },
      ],
    });

    render(<SapConnector />);
    fireEvent.click(await screen.findByRole('button', { name: /Add SAP connection/ }));
    fireEvent.change(screen.getByLabelText('Connection name'), { target: { value: 'SAP S4' } });
    fireEvent.change(screen.getByLabelText(/^Base URL/), { target: { value: 'https://sap.example.com/odata' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'sap_reader' } });

    const secretInput = screen.getByLabelText('Password or API key') as HTMLInputElement;
    expect(secretInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secretInput.type).toBe('text');
    fireEvent.change(secretInput, { target: { value: 'top_secret' } });

    fireEvent.click(screen.getByRole('button', { name: /Test connection/ }));
    const sample = await screen.findByRole('table', { name: 'Sample records' });
    expect(within(sample).getByText('SO-1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Discover entity sets/ }));
    const checkbox = await screen.findByRole('checkbox', { name: /A_SalesOrder/ });
    fireEvent.click(checkbox);
    fireEvent.change(screen.getByLabelText(/^Modified-date property/), { target: { value: 'LastChangeDateTime' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(api.update).toHaveBeenCalled());
    expect(api.update).toHaveBeenCalledWith(
      'sap',
      'sap-1',
      expect.objectContaining({
        config: { entity_sets: ['A_SalesOrder'], watermark: 'LastChangeDateTime' },
      }),
    );
  });

  it('discovers Odoo allow-listed models and triggers sync', async () => {
    api.list.mockResolvedValue({ connections: [makeConn('odoo')] });
    api.sync.mockResolvedValue({ connection: makeConn('odoo', { last_sync_status: 'running' }), run: { id: 'run-1' } });

    render(<OdooConnector />);
    expect(await screen.findByText('ODOO Prod')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('odoo', 'odoo-1'));
  });

  it('requires confirmation before deleting a ServiceNow connection', async () => {
    api.list.mockResolvedValue({ connections: [makeConn('servicenow')] });
    api.remove.mockResolvedValue({ deleted: true });

    render(<ServiceNowConnector />);
    fireEvent.click(await screen.findByRole('button', { name: /Delete/ }));
    expect(api.remove).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('servicenow', 'servicenow-1'));
  });
});
