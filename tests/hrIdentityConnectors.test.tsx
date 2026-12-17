import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';

const api = vi.hoisted(() => ({
  state: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  test: vi.fn(),
  connectEntra: vi.fn(),
  sync: vi.fn(),
}));
const showToast = vi.hoisted(() => vi.fn());

vi.mock('../src/api/hrIdentity', () => ({ hrIdentityApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast }) }));

import WorkdayConnector from '../src/components/workspace/DatabaseConnector/WorkdayConnector';
import DarwinboxConnector from '../src/components/workspace/DatabaseConnector/DarwinboxConnector';
import OktaConnector from '../src/components/workspace/DatabaseConnector/OktaConnector';
import EntraConnector from '../src/components/workspace/DatabaseConnector/EntraConnector';

const baseState = (overrides: Record<string, unknown> = {}) => ({
  ready: true,
  services: {
    workday: null,
    darwinbox: null,
    okta: null,
    entra: null,
  },
  entra: {
    configured: false,
    credentials: {
      source: null,
      client_id: null,
      directory: 'organizations',
      has_ms_settings_table: true,
    },
    redirect_uri: 'http://localhost:8000/api/v1/hr-identity/entra/callback',
    scopes: 'offline_access User.Read.All Group.Read.All Directory.Read.All',
  },
  ...overrides,
});

const makeConn = (service: 'workday' | 'darwinbox' | 'okta' | 'entra', overrides: Record<string, unknown> = {}) => ({
  id: `${service}-conn-1`,
  service,
  base_url:
    service === 'workday'
      ? 'https://wd2-impl.workday.com/ccx/service/customreport2/acme/isu/Workers?format=json'
      : service === 'darwinbox'
        ? 'https://acme.darwinbox.in'
        : service === 'okta'
          ? 'https://acme.okta.com'
          : 'organizations',
  auth_type: service === 'workday' ? 'basic' : service === 'darwinbox' ? 'api_key' : service === 'okta' ? 'ssws' : 'oauth2',
  username_or_key: service === 'workday' ? 'isu_reader' : null,
  has_secret: true,
  account_name: `${service}.example`,
  scope: { sync_users: true, sync_groups: true },
  field_map:
    service === 'workday'
      ? { worker_id: 'Worker_ID', name: 'Full_Name' }
      : service === 'darwinbox'
        ? { employee_id: 'emp_id', name: 'full_name' }
        : null,
  status: 'connected',
  status_message: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_message: null,
  record_count: 25,
  created_date: null,
  ...overrides,
});

describe('HR & Identity Connectors', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    showToast.mockReset();
  });

  it('renders retryable error and migration_pending notice', async () => {
    api.state.mockRejectedValueOnce(new Error('network error')).mockResolvedValueOnce(baseState());
    const { unmount } = render(<WorkdayConnector />);
    expect(await screen.findByText('network error')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Connect Workday')).toBeInTheDocument();
    unmount();

    api.state.mockRejectedValueOnce(
      new ApiError('pending', {
        status: 409,
        statusText: '',
        url: '',
        method: 'GET',
        responseText: '',
        responseJson: { error: 'migration_pending', message: 'pending' },
      }),
    );
    render(<OktaConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });

  it('configures Workday, toggles secret visibility, tests columns, maps allowed fields, and syncs', async () => {
    const wdConn = makeConn('workday', { field_map: {} });
    const wdMapped = makeConn('workday', { field_map: { worker_id: 'Worker_ID', name: 'Full_Name' } });

    api.state.mockResolvedValueOnce(baseState());
    api.save.mockResolvedValueOnce({ connection: wdConn, state: baseState({ services: { ...baseState().services, workday: wdConn } }) });
    api.test.mockResolvedValueOnce({
      ok: true,
      status: 200,
      columns: ['Worker_ID', 'Full_Name', 'Dept'],
      allowed_fields: ['worker_id', 'name', 'department', 'job_title', 'location', 'status', 'hire_date'],
      record_count_in_sample: 2,
      sample: [{ Worker_ID: 'WD-1', Full_Name: 'Asha Rao', Dept: 'Engineering' }],
    });
    api.state.mockResolvedValueOnce(baseState({ services: { ...baseState().services, workday: wdConn } }));
    api.save.mockResolvedValueOnce({ connection: wdMapped, state: baseState({ services: { ...baseState().services, workday: wdMapped } }) });
    api.sync.mockResolvedValueOnce({ connection: makeConn('workday', { status: 'syncing', last_sync_status: 'running' }) });

    render(<WorkdayConnector />);
    fireEvent.change(await screen.findByLabelText(/^Workday RaaS/), {
      target: { value: 'https://wd2-impl.workday.com/ccx/service/customreport2/acme/isu/Workers?format=json' },
    });
    fireEvent.change(screen.getByLabelText('ISU Username'), { target: { value: 'isu_reader' } });

    const secretInput = screen.getByLabelText('ISU Password') as HTMLInputElement;
    expect(secretInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show isu password' }));
    expect(secretInput.type).toBe('text');
    fireEvent.change(secretInput, { target: { value: 'wd_secret_123' } });

    fireEvent.click(screen.getByRole('button', { name: /Save settings/ }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('workday', expect.objectContaining({ auth_type: 'basic', username_or_key: 'isu_reader', secret: 'wd_secret_123' })));

    fireEvent.click(await screen.findByRole('button', { name: /Test connection/ }));
    const table = await screen.findByRole('table', { name: 'Preview sample' });
    expect(within(table).getByText('Asha Rao')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Map worker_id'), { target: { value: 'Worker_ID' } });
    fireEvent.change(screen.getByLabelText('Map name'), { target: { value: 'Full_Name' } });
    fireEvent.click(screen.getByRole('button', { name: /Save settings/ }));

    await waitFor(() => expect(api.save).toHaveBeenLastCalledWith('workday', expect.objectContaining({
      field_map: { worker_id: 'Worker_ID', name: 'Full_Name' },
    })));

    fireEvent.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('workday'));
  });

  it('saves Darwinbox with hard-coded /masterapi/employee notice and confirms disconnect', async () => {
    api.state.mockResolvedValue(baseState({ services: { ...baseState().services, darwinbox: makeConn('darwinbox') } }));
    api.remove.mockResolvedValue({ disconnected: true });

    render(<DarwinboxConnector />);
    expect(await screen.findByText(/\/masterapi\/employee/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }));
    expect(api.remove).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('darwinbox'));
  });

  it('displays Entra dual credential reuse notice, callback status, and initiates OAuth', async () => {
    api.state.mockResolvedValue(baseState({
      entra: {
        configured: true,
        credentials: {
          source: 'microsoft_settings',
          client_id: 'ms-shared-id',
          directory: 'organizations',
          has_ms_settings_table: true,
        },
        redirect_uri: 'http://localhost:8000/api/v1/hr-identity/entra/callback',
        scopes: 'offline_access User.Read.All Group.Read.All Directory.Read.All',
      },
    }));
    api.connectEntra.mockResolvedValue({ url: 'about:blank#entra' });

    const { unmount } = render(<EntraConnector callback={{ status: 'connected' }} />);
    expect(await screen.findByText(/Reusing your tenant's Microsoft 365 app registration/)).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith('success', expect.stringContaining('Microsoft Entra ID connected'));

    fireEvent.click(screen.getByRole('button', { name: /Connect Microsoft Entra ID/ }));
    await waitFor(() => expect(api.connectEntra).toHaveBeenCalledTimes(1));
    unmount();

    // Error callback notice
    render(<EntraConnector callback={{ status: 'error', reason: 'bad_state' }} />);
    expect(await screen.findByText(/sign-in link expired/i)).toBeInTheDocument();
  });
});
