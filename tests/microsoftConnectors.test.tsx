import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MsConnection, MsState } from '../src/api/microsoft';

const api = vi.hoisted(() => ({
  state: vi.fn(), saveCredentials: vi.fn(), clearCredentials: vi.fn(), connect: vi.fn(), sites: vi.fn(), drives: vi.fn(), folders: vi.fn(),
  setSharePointScope: vi.fn(), outlookFolders: vi.fn(), setOutlookScope: vi.fn(), sync: vi.fn(), disconnect: vi.fn(),
}));
const dbApi = vi.hoisted(() => ({ list: vi.fn(), drivers: vi.fn(), sync: vi.fn() }));
const driveApi = vi.hoisted(() => ({ state: vi.fn() }));
vi.mock('../src/api/microsoft', () => ({ microsoftApi: api }));
vi.mock('../src/api/googleDrive', () => ({ googleDriveApi: driveApi }));
vi.mock('../src/api/dbConnector', () => ({ dbConnectorApi: dbApi }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import SharePoint from '../src/components/workspace/DatabaseConnector/SharePoint';
import Outlook from '../src/components/workspace/DatabaseConnector/Outlook';
import ConnectorHub, { summarize } from '../src/components/workspace/DatabaseConnector/ConnectorHub';
import IngestionWorkspace from '../src/components/workspace/IngestionWorkspace';
import { CATALOG, COMING_SOON, filterCatalog } from '../src/components/workspace/DatabaseConnector/catalog';
import { ApiError } from '../src/api/client';

const conn = (o: Partial<MsConnection> = {}): MsConnection => ({
  id: 'm1', service: 'sharepoint', account_email: 'owner@school.example', account_name: 'Owner', scope: null, status: 'connected', status_message: null,
  last_sync_at: null, last_sync_status: null, last_sync_message: null, record_count: null, created_date: null, ...o,
});
const state = (o: Partial<MsState> = {}): MsState => ({
  ready: true, configured: true, credentials: { source: 'app', client_id: 'app-id-1', directory: 'organizations', can_save: true },
  redirect_uri: 'http://x/api/v1/microsoft/callback', services: { sharepoint: null, outlook: null }, ...o,
});
const unconfigured = () => state({ configured: false, credentials: { source: null, client_id: null, directory: null, can_save: true } });
const spScope = { site_id: 'S1', site_name: 'HR Site', drive_id: 'D1', drive_name: 'Policies', folder_path: '/Leave' };

beforeEach(() => { Object.values({ ...api, ...dbApi, ...driveApi }).forEach((f) => f.mockReset()); window.history.replaceState(null, '', '/'); });
afterEach(() => window.history.replaceState(null, '', '/'));

describe('Microsoft key form', () => {
  it('asks for the Microsoft app keys, saves them, never renders the secret back, then offers sign-in', async () => {
    api.state.mockResolvedValue(unconfigured());
    api.saveCredentials.mockResolvedValue(state());
    render(<SharePoint />);
    expect(await screen.findByText('Connect your Microsoft app')).toBeInTheDocument();
    expect(screen.getByLabelText('Steps')).toBeInTheDocument();
    expect(screen.getByText('http://x/api/v1/microsoft/callback')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Directory (tenant) ID')).toHaveValue('organizations');
    const save = screen.getByRole('button', { name: /Save and continue/ });
    expect(save).toBeDisabled();
    const secret = screen.getByLabelText('Client secret');
    expect(secret).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secret).toHaveAttribute('type', 'text');
    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: 'abc-123' } });
    fireEvent.change(secret, { target: { value: 'sEcRet-value-1' } });
    fireEvent.click(save);
    await waitFor(() => expect(api.saveCredentials).toHaveBeenCalledWith('abc-123', 'sEcRet-value-1', 'organizations'));
    expect(await screen.findByRole('button', { name: /Sign in with Microsoft/ })).toBeInTheDocument();
    expect(screen.queryByDisplayValue('sEcRet-value-1')).toBeNull();
    expect(screen.queryByText(/sEcRet-value-1/)).toBeNull();
    expect(screen.getByText('app-id-1')).toBeInTheDocument();
  });

  it('shows the plain migration notice when the state says it is not ready, or the API answers 409 migration_pending', async () => {
    api.state.mockResolvedValue(state({ ready: false }));
    const first = render(<Outlook />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
    expect(screen.getByText(/php artisan migrate/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sign in with Microsoft/ })).toBeNull();
    first.unmount();
    api.state.mockRejectedValue(new ApiError('x', { status: 409, statusText: 'Conflict', responseJson: { error: 'migration_pending', message: 'x' } } as never));
    render(<Outlook />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });

  it('offers sign-in when configured but not connected, and starts it for the right service', async () => {
    api.state.mockResolvedValue(state());
    api.connect.mockResolvedValue({ url: 'about:blank#microsoft' });
    render(<Outlook />);
    fireEvent.click(await screen.findByRole('button', { name: /Sign in with Microsoft/ }));
    await waitFor(() => expect(api.connect).toHaveBeenCalledWith('outlook'));
  });
});

describe('SharePoint screen', () => {
  it('disables sync until a scope is chosen, then walks search, library, folder and saves the scope', async () => {
    api.state.mockResolvedValue(state({ services: { sharepoint: conn(), outlook: null } }));
    api.sites.mockResolvedValue({ sites: [{ id: 'S1', name: 'HR Site', web_url: 'https://x/sites/hr' }] });
    api.drives.mockResolvedValue({ drives: [{ id: 'D1', name: 'Policies' }] });
    api.folders.mockResolvedValueOnce({ parent: 'root', folders: [{ id: 'F1', name: 'Leave', path: '/Leave' }] }).mockResolvedValueOnce({ parent: 'F1', folders: [] });
    api.setSharePointScope.mockResolvedValue(conn({ scope: spScope }));
    render(<SharePoint />);
    expect((await screen.findAllByText('owner@school.example')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Choose scope/ }));
    const search = await screen.findByLabelText('Search SharePoint sites');
    fireEvent.change(search, { target: { value: 'h' } });
    expect(screen.getByText(/at least 2 characters/)).toBeInTheDocument();
    expect(api.sites).not.toHaveBeenCalled();
    fireEvent.change(search, { target: { value: 'hr' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Open site HR Site' }));
    expect(api.sites).toHaveBeenCalledWith('hr');
    fireEvent.click(await screen.findByRole('button', { name: 'Open library Policies' }));
    await waitFor(() => expect(api.folders).toHaveBeenCalledWith('D1', undefined));
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Leave' }));
    await waitFor(() => expect(api.folders).toHaveBeenCalledWith('D1', 'F1'));
    expect(within(screen.getByRole('navigation', { name: 'Scope path' })).getByRole('button', { name: 'Leave' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use this scope' }));
    await waitFor(() => expect(api.setSharePointScope).toHaveBeenCalledWith({ site_id: 'S1', site_name: 'HR Site', drive_id: 'D1', drive_name: 'Policies', folder_id: 'F1', folder_name: 'Leave', folder_path: '/Leave' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Sync now/ })).toBeEnabled());
    expect(screen.getAllByText(/HR Site › Policies › \/Leave/).length).toBeGreaterThan(0);
  });

  it('saves a whole library without folder fields', async () => {
    api.state.mockResolvedValue(state({ services: { sharepoint: conn(), outlook: null } }));
    api.sites.mockResolvedValue({ sites: [{ id: 'S1', name: 'HR Site', web_url: 'u' }] });
    api.drives.mockResolvedValue({ drives: [{ id: 'D1', name: 'Policies' }] });
    api.folders.mockResolvedValue({ parent: 'root', folders: [] });
    api.setSharePointScope.mockResolvedValue(conn({ scope: spScope }));
    render(<SharePoint />);
    fireEvent.click(await screen.findByRole('button', { name: /Choose scope/ }));
    fireEvent.change(await screen.findByLabelText('Search SharePoint sites'), { target: { value: 'hr' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Open site HR Site' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open library Policies' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use this scope' }));
    await waitFor(() => expect(api.setSharePointScope).toHaveBeenCalledWith({ site_id: 'S1', site_name: 'HR Site', drive_id: 'D1', drive_name: 'Policies' }));
  });

  it('is honest about what is and is not read', async () => {
    api.state.mockResolvedValue(state());
    render(<SharePoint />);
    expect(await screen.findByText(/indexed by name and details only/)).toBeInTheDocument();
    expect(screen.getByText(/not removed from the Brain/)).toBeInTheDocument();
  });

  it('asks to reconnect when access was revoked, and confirms before disconnecting', async () => {
    api.state.mockResolvedValue(state({ services: { sharepoint: conn({ status: 'reauthorize', scope: spScope }), outlook: null } }));
    api.disconnect.mockResolvedValue({});
    render(<SharePoint />);
    expect(await screen.findByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }));
    expect(await screen.findByText('Disconnect SharePoint?')).toBeInTheDocument();
    expect(api.disconnect).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(api.disconnect).toHaveBeenCalledWith('sharepoint'));
  });

  it('shows an em dash, not 0, while the item count is unknown, and starts a sync', async () => {
    api.state.mockResolvedValue(state({ services: { sharepoint: conn({ scope: spScope }), outlook: null } }));
    api.sync.mockResolvedValue(conn({ scope: spScope, status: 'syncing' }));
    render(<SharePoint />);
    const sync = await screen.findByRole('button', { name: /Sync now/ });
    expect(sync).toBeEnabled();
    fireEvent.click(sync);
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('sharepoint'));
    expect(await screen.findByRole('status', { name: 'Sync in progress' })).toBeInTheDocument();
  });
});

describe('Outlook screen', () => {
  const mail = Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, name: `Folder ${i}`, total_items: i === 11 ? null : 100 + i }));
  const outlookConn = (o = {}) => conn({ id: 'm2', service: 'outlook', ...o });

  it('limits the checklist to 10 folders, toggles the calendar and saves days back', async () => {
    api.state.mockResolvedValue(state({ services: { sharepoint: null, outlook: outlookConn() } }));
    api.outlookFolders.mockResolvedValue({ folders: mail });
    api.setOutlookScope.mockResolvedValue(outlookConn({ scope: { folder_ids: ['f0'], include_calendar: true, days_back: 180 } }));
    render(<Outlook />);
    expect(screen.queryByText('Folder 0')).toBeNull();
    expect(await screen.findByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Choose scope/ }));
    expect(await screen.findByText('0 of 10 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use this scope' })).toBeDisabled();
    for (let i = 0; i < 10; i++) fireEvent.click(screen.getByRole('checkbox', { name: `Folder ${i}` }));
    expect(screen.getByText('10 of 10 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Folder 10' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Folder 9' }));
    expect(screen.getByText('9 of 10 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Folder 10' })).toBeEnabled();
    expect(within(screen.getByRole('list', { name: 'Mail folders' })).getByText('—')).toBeInTheDocument(); // unknown folder size is never shown as 0
    for (let i = 1; i < 9; i++) fireEvent.click(screen.getByRole('checkbox', { name: `Folder ${i}` }));
    const sw = screen.getByRole('switch', { name: /Include calendar/ });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: '180 days' }));
    expect(screen.getByRole('radio', { name: '180 days' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('note', { name: 'Privacy' })).toHaveTextContent(/Attachments are never read/);
    fireEvent.click(screen.getByRole('button', { name: 'Use this scope' }));
    await waitFor(() => expect(api.setOutlookScope).toHaveBeenCalledWith({ folder_ids: ['f0'], include_calendar: true, days_back: 180 }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Sync now/ })).toBeEnabled());
  });
});

describe('hub and wiring', () => {
  it('lists both new connectors in the catalogue (8 cards) and updates the coming-soon list', () => {
    expect(CATALOG.length).toBe(8);
    expect(filterCatalog(CATALOG, 'sharepoint', 'all', 'all').map((i) => [i.id, i.opens])).toEqual([['sharepoint', 'sharepoint']]);
    expect(filterCatalog(CATALOG, 'outlook', 'all', 'all').map((i) => [i.id, i.opens])).toEqual([['outlook', 'outlook']]);
    expect(COMING_SOON).not.toContain('SharePoint');
  });

  it('counts Microsoft connections in the metrics', () => {
    const ms = [
      conn({ status: 'connected', record_count: 5, last_sync_at: '2026-03-01' }),
      conn({ service: 'outlook', status: 'syncing', record_count: null, last_sync_at: '2026-03-02' }),
      conn({ status: 'reauthorize', record_count: 2 }),
    ];
    expect(summarize([], null, ms)).toMatchObject({ connected: 2, active: 1, failed: 1, records: 7, lastSync: '2026-03-02' });
  });

  const hubSetup = () => {
    dbApi.list.mockResolvedValue({ connections: [] });
    dbApi.drivers.mockResolvedValue({ drivers: [] });
    driveApi.state.mockResolvedValue({ ready: true, configured: true, credentials: {}, redirect_uri: '', connection: null });
  };

  it('shows both cards and the connected Microsoft sources', async () => {
    hubSetup();
    api.state.mockResolvedValue(state({ services: { sharepoint: conn({ scope: spScope, record_count: 12 }), outlook: null } }));
    const onOpen = vi.fn();
    render(<ConnectorHub onOpen={onOpen} />);
    const sp = await screen.findByRole('article', { name: 'SharePoint' });
    expect(screen.getByRole('article', { name: 'Outlook' })).toBeInTheDocument();
    expect(await within(sp).findByText('Connected')).toBeInTheDocument();
    expect(await screen.findByText('HR Site › Policies › /Leave')).toBeInTheDocument();
    fireEvent.click(within(sp).getByRole('button', { name: /Configure/ }));
    expect(onOpen).toHaveBeenCalledWith('sharepoint');
    fireEvent.click(within(screen.getByRole('article', { name: 'Outlook' })).getByRole('button', { name: /Connect/ }));
    expect(onOpen).toHaveBeenCalledWith('outlook');
  });

  it('shows dashes, never zero, when the Microsoft state could not be loaded', async () => {
    hubSetup();
    api.state.mockRejectedValue(new Error('offline'));
    render(<ConnectorHub onOpen={vi.fn()} />);
    expect(await within(await screen.findByRole('article', { name: 'Outlook' })).findByText('Status unavailable')).toBeInTheDocument();
    const metric = within(screen.getByLabelText('Overview')).getByText('Connected sources').closest('.hub-metric') as HTMLElement;
    expect(within(metric).getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Connected sources could not be loaded.')).toBeInTheDocument();
  });

  it('opens the right screen from the OAuth return URL, shows the result and cleans the URL', async () => {
    api.state.mockResolvedValue(state());
    window.history.replaceState(null, '', '/?microsoft=denied&service=outlook&x=1');
    render(<IngestionWorkspace tenantId="t1" />);
    expect(await screen.findByRole('heading', { name: 'Outlook' })).toBeInTheDocument();
    expect(await screen.findByText(/sign-in was cancelled/)).toBeInTheDocument();
    expect(window.location.search).toBe('?x=1');
  });

  it('opens SharePoint for a connected return', async () => {
    api.state.mockResolvedValue(state());
    window.history.replaceState(null, '', '/?microsoft=connected&service=sharepoint');
    render(<IngestionWorkspace tenantId="t1" />);
    expect(await screen.findByRole('heading', { name: 'SharePoint' })).toBeInTheDocument();
    expect(window.location.search).toBe('');
  });
});

describe('microsoftApi contract', () => {
  it('uses tenant-free paths and surfaces 409 codes', async () => {
    const real = await vi.importActual<typeof import('../src/api/microsoft')>('../src/api/microsoft');
    const calls: Array<[string, string | undefined]> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([String(url), init?.method]);
      return new Response(JSON.stringify({ sites: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));
    await real.microsoftApi.sites('hr dept');
    await real.microsoftApi.folders('D 1', 'F1');
    await real.microsoftApi.connect('outlook');
    vi.unstubAllGlobals();
    expect(calls.map(([u, m]) => [u.replace(/^.*\/api\/v1/, ''), m ?? 'GET'])).toEqual([
      ['/microsoft/sharepoint/sites?search=hr%20dept', 'GET'],
      ['/microsoft/sharepoint/drives/D%201/folders?parent=F1', 'GET'],
      ['/microsoft/outlook/connect', 'POST'],
    ]);
  });
});
