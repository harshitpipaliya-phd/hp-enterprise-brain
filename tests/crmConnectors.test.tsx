import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmConnection, CrmServiceId, CrmServiceState, CrmState } from '../src/api/crm';

const api = vi.hoisted(() => ({
  state: vi.fn(),
  saveCredentials: vi.fn(),
  clearCredentials: vi.fn(),
  connect: vi.fn(),
  setScope: vi.fn(),
  sync: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock('../src/api/crm', () => ({ crmApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import SalesforceConnector from '../src/components/workspace/DatabaseConnector/SalesforceConnector';
import HubSpotConnector from '../src/components/workspace/DatabaseConnector/HubSpotConnector';
import ZohoCrmConnector from '../src/components/workspace/DatabaseConnector/ZohoCrmConnector';
import { ApiError } from '../src/api/client';

const conn = (service: CrmServiceId, o: Partial<CrmConnection> = {}): CrmConnection => ({
  id: `${service}-1`,
  service,
  instance_url: service === 'salesforce' ? 'https://acme.my.salesforce.com' : service === 'hubspot' ? 'https://api.hubapi.com' : 'https://www.zohoapis.com',
  account_email: null,
  account_name: service === 'salesforce' ? 'acme.my.salesforce.com' : service === 'hubspot' ? 'HubSpot' : 'Zoho CRM (COM)',
  scope: null,
  status: 'connected',
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: null,
  created_date: null,
  ...o,
});

const svc = (configured = true, overrides: Partial<CrmServiceState> = {}): CrmServiceState => ({
  configured,
  credentials: {
    source: configured ? 'app' : null,
    client_id: configured ? 'cid-123' : null,
    options: {},
    can_save: true,
  },
  connection: null,
  ...overrides,
});

const makeState = (o: Partial<CrmState> = {}, svcOverrides: Partial<Record<CrmServiceId, CrmServiceState>> = {}): CrmState => ({
  ready: true,
  redirect_uri: 'http://x/api/v1/crm/callback',
  services: {
    salesforce: svc(true, svcOverrides.salesforce),
    hubspot: svc(true, svcOverrides.hubspot),
    zohocrm: svc(true, svcOverrides.zohocrm),
  },
  ...o,
});

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
});

describe('SalesforceConnector', () => {
  it('saves environment and credentials with write-only secret toggle, then initiates OAuth', async () => {
    api.state.mockResolvedValue(makeState({}, {
      salesforce: svc(false, { credentials: { source: null, client_id: null, options: { env: 'login' }, can_save: true } }),
    }));
    api.saveCredentials.mockResolvedValue(makeState({}, {
      salesforce: svc(true, { credentials: { source: 'app', client_id: 'sf-cid', options: { env: 'test' }, can_save: true } }),
    }));
    api.connect.mockResolvedValue({ url: 'about:blank#sf' });

    render(<SalesforceConnector />);
    expect(await screen.findByText('Connect your Salesforce Connected App')).toBeInTheDocument();
    expect(screen.getByText('http://x/api/v1/crm/callback')).toBeInTheDocument();

    const save = screen.getByRole('button', { name: /Save and continue/ });
    expect(save).toBeDisabled();

    const secret = screen.getByLabelText('Client secret');
    expect(secret).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secret).toHaveAttribute('type', 'text');

    fireEvent.change(screen.getByLabelText('Salesforce environment'), { target: { value: 'test' } });
    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: 'sf-cid' } });
    fireEvent.change(secret, { target: { value: 'SfSecret-9876' } });
    fireEvent.click(save);

    await waitFor(() => expect(api.saveCredentials).toHaveBeenCalledWith('salesforce', {
      client_id: 'sf-cid',
      client_secret: 'SfSecret-9876',
      env: 'test',
    }));

    const connectBtn = await screen.findByRole('button', { name: /Connect Salesforce/ });
    expect(screen.queryByText(/SfSecret-9876/)).toBeNull();
    expect(screen.queryByDisplayValue('SfSecret-9876')).toBeNull();

    fireEvent.click(connectBtn);
    await waitFor(() => expect(api.connect).toHaveBeenCalledWith('salesforce'));
  });

  it('shows migration notice when ready=false or 409 migration_pending', async () => {
    api.state.mockResolvedValue(makeState({ ready: false }));
    const first = render(<SalesforceConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
    first.unmount();

    api.state.mockRejectedValue(new ApiError('x', {
      status: 409, statusText: 'Conflict', responseJson: { error: 'migration_pending', message: 'x' },
    } as never));
    render(<SalesforceConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });
});

describe('HubSpotConnector', () => {
  it('picks safe CRM objects with privacy notice, saves scope, and starts sync', async () => {
    api.state.mockResolvedValue(makeState({}, {
      hubspot: svc(true, { connection: conn('hubspot') }),
    }));
    api.setScope.mockResolvedValue({
      connection: conn('hubspot', { scope: { objects: ['deals', 'companies'], days_back: 180 } }),
    });
    api.sync.mockResolvedValue({
      connection: conn('hubspot', { scope: { objects: ['deals', 'companies'], days_back: 180 }, status: 'syncing' }),
    });

    render(<HubSpotConnector />);
    const syncBtn = await screen.findByRole('button', { name: /Sync now/ });
    expect(syncBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Choose objects/ }));
    expect(await screen.findByText('0 of 4 selected')).toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Privacy' })).toHaveTextContent(/email, phone, address, and personal contact names are never stored/);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Deals' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Companies' }));
    fireEvent.click(screen.getByRole('radio', { name: '180 days' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this scope' }));

    await waitFor(() => expect(api.setScope).toHaveBeenCalledWith('hubspot', {
      objects: ['deals', 'companies'],
      days_back: 180,
    }));

    const enabledSync = await screen.findByRole('button', { name: /Sync now/ });
    expect(enabledSync).toBeEnabled();
    fireEvent.click(enabledSync);

    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('hubspot'));
    expect(await screen.findByRole('status', { name: 'Sync in progress' })).toBeInTheDocument();
  });
});

describe('ZohoCrmConnector', () => {
  it('supports Zoho DC selection, reauthorize prompt, confirm disconnect, and callback errors', async () => {
    api.state.mockResolvedValue(makeState({}, {
      zohocrm: svc(false, { credentials: { source: null, client_id: null, options: { dc: 'com' }, can_save: true } }),
    }));
    api.saveCredentials.mockResolvedValue(makeState({}, {
      zohocrm: svc(true, {
        credentials: { source: 'app', client_id: 'z-cid', options: { dc: 'in' }, can_save: true },
        connection: conn('zohocrm', { status: 'reauthorize', scope: { objects: ['Deals'], days_back: 90 } }),
      }),
    }));
    api.disconnect.mockResolvedValue({ disconnected: true });

    render(<ZohoCrmConnector callback={{ status: 'error', reason: 'invalid_instance_url' }} />);
    expect(await screen.findByText(/disallowed API host/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Zoho data centre'), { target: { value: 'in' } });
    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: 'z-cid' } });
    fireEvent.change(screen.getByLabelText('Client secret'), { target: { value: 'ZohoSecret!123' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/ }));

    await waitFor(() => expect(api.saveCredentials).toHaveBeenCalledWith('zohocrm', {
      client_id: 'z-cid',
      client_secret: 'ZohoSecret!123',
      dc: 'in',
    }));

    expect(await screen.findByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sync now/ })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }));
    expect(await screen.findByText('Disconnect Zoho CRM?')).toBeInTheDocument();
    expect(api.disconnect).not.toHaveBeenCalled();

    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(api.disconnect).toHaveBeenCalledWith('zohocrm'));
  });
});
