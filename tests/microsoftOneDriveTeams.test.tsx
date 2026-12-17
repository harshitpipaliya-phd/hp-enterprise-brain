import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MsConnection, MsState } from '../src/api/microsoft';

const api = vi.hoisted(() => ({
  state: vi.fn(), saveCredentials: vi.fn(), clearCredentials: vi.fn(), connect: vi.fn(), oneDriveFolders: vi.fn(), setOneDriveScope: vi.fn(),
  teamsChannels: vi.fn(), setTeamsScope: vi.fn(), sync: vi.fn(), disconnect: vi.fn(),
}));
vi.mock('../src/api/microsoft', () => ({ microsoftApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import OneDrive from '../src/components/workspace/DatabaseConnector/OneDrive';
import Teams from '../src/components/workspace/DatabaseConnector/Teams';

const conn = (service: 'onedrive' | 'teams', o: Partial<MsConnection> = {}): MsConnection => ({
  id: 'c1', service, account_email: 'ada@contoso.example', account_name: 'Ada', scope: null, status: 'connected', status_message: null,
  last_sync_at: null, last_sync_status: null, last_sync_message: null, record_count: null, created_date: null, ...o,
});
const state = (o: Partial<MsState> = {}): MsState => ({
  ready: true, configured: true, credentials: { source: 'app', client_id: 'app-id-1', directory: 'organizations', can_save: true },
  redirect_uri: 'http://x/api/v1/microsoft/callback', services: { sharepoint: null, outlook: null }, ...o,
});
const channels = Array.from({ length: 12 }, (_, i) => ({ team_id: i < 6 ? 'T1' : 'T2', team_name: i < 6 ? 'Engineering' : 'Operations', channel_id: `19:c${i}@thread.tacv2`, channel_name: `Chan ${i}` }));

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); window.history.replaceState(null, '', '/'); });

describe('OneDrive screen', () => {
  it('starts sign-in for onedrive, then browses folders from the drive root and saves a folder scope', async () => {
    api.state.mockResolvedValue(state());
    api.connect.mockResolvedValue({ url: 'about:blank#ms' });
    const first = render(<OneDrive />);
    fireEvent.click(await screen.findByRole('button', { name: /Sign in with Microsoft/ }));
    await waitFor(() => expect(api.connect).toHaveBeenCalledWith('onedrive'));
    first.unmount();

    api.state.mockResolvedValue(state({ services: { sharepoint: null, outlook: null, onedrive: conn('onedrive') } }));
    api.oneDriveFolders.mockResolvedValueOnce({ parent: 'root', drive: { id: 'D', name: 'OneDrive' }, folders: [{ id: 'F1', name: 'Projects' }] })
      .mockResolvedValueOnce({ parent: 'F1', drive: { id: 'D', name: 'OneDrive' }, folders: [] });
    api.setOneDriveScope.mockResolvedValue(conn('onedrive', { scope: { drive_id: 'D', folder_path: '/Projects' } }));
    render(<OneDrive />);
    expect(await screen.findByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Choose scope/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Projects' }));
    await waitFor(() => expect(api.oneDriveFolders).toHaveBeenLastCalledWith('F1'));
    expect(within(screen.getByRole('navigation', { name: 'Scope path' })).getByRole('button', { name: 'Projects' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use this folder' }));
    await waitFor(() => expect(api.setOneDriveScope).toHaveBeenCalledWith({ folder_id: 'F1', folder_name: 'Projects', folder_path: '/Projects' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Sync now/ })).toBeEnabled());
    expect(screen.getAllByText(/OneDrive › \/Projects/).length).toBeGreaterThan(0);
  });

  it('saves the whole drive with no folder fields, and says what is not read', async () => {
    api.state.mockResolvedValue(state({ services: { sharepoint: null, outlook: null, onedrive: conn('onedrive') } }));
    api.oneDriveFolders.mockResolvedValue({ parent: 'root', drive: { id: 'D', name: 'OneDrive' }, folders: [] });
    api.setOneDriveScope.mockResolvedValue(conn('onedrive', { scope: { drive_id: 'D', folder_id: null } }));
    render(<OneDrive />);
    fireEvent.click(await screen.findByRole('button', { name: /Choose scope/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use the whole drive' }));
    await waitFor(() => expect(api.setOneDriveScope).toHaveBeenCalledWith({}));
    expect(screen.getByText(/indexed by name and details only/)).toBeInTheDocument();
    expect(screen.getByText(/not removed from the Brain/)).toBeInTheDocument();
  });
});

describe('Teams screen', () => {
  it('warns about admin consent in the key form and states that chats are not included', async () => {
    api.state.mockResolvedValue(state({ configured: false, credentials: { source: null, client_id: null, directory: null, can_save: true } }));
    render(<Teams />);
    expect(await screen.findByText('Connect your Microsoft app')).toBeInTheDocument();
    expect(screen.getByText(/requires ADMINISTRATOR consent/)).toBeInTheDocument();
    expect(screen.getByText(/Chats, direct messages and meeting transcripts are not included/)).toBeInTheDocument();
  });

  it('groups channels by team, caps the selection at 10, and saves ids with days back', async () => {
    api.state.mockResolvedValue(state({ services: { sharepoint: null, outlook: null, teams: conn('teams') } }));
    api.teamsChannels.mockResolvedValue({ channels });
    api.setTeamsScope.mockResolvedValue(conn('teams', { scope: { channels: [{ team_id: 'T1', channel_id: '19:c0@thread.tacv2' }], days_back: 180 } }));
    render(<Teams />);
    expect(await screen.findByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Choose scope/ }));
    expect(await screen.findByRole('region', { name: 'Team Engineering' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Team Operations' })).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Use this scope' });
    expect(save).toBeDisabled();

    for (let i = 0; i < 10; i++) fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(`Chan ${i}$`) }));
    expect(screen.getByText('10 of 10 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Chan 10$/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /Chan 1$/ }));   // untick: room again
    expect(screen.getByRole('checkbox', { name: /Chan 10$/ })).toBeEnabled();
    for (let i = 2; i < 10; i++) fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(`Chan ${i}$`) }));
    fireEvent.click(screen.getByRole('radio', { name: '180 days' }));
    expect(screen.getByRole('note', { name: 'Privacy' })).toHaveTextContent(/Channel messages only/);
    fireEvent.click(save);
    await waitFor(() => expect(api.setTeamsScope).toHaveBeenCalledWith({ channels: [{ team_id: 'T1', channel_id: '19:c0@thread.tacv2' }], days_back: 180 }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Sync now/ })).toBeEnabled());
    expect(screen.getAllByText(/1 channel · last 180 days/).length).toBeGreaterThan(0);
  });

  it('runs sync for teams', async () => {
    api.state.mockResolvedValue(state({ services: { sharepoint: null, outlook: null, teams: conn('teams', { scope: { channels: [{ team_id: 'T1', channel_id: 'c' }], days_back: 90 } }) } }));
    api.sync.mockResolvedValue(conn('teams', { status: 'syncing', scope: { channels: [{ team_id: 'T1', channel_id: 'c' }], days_back: 90 } }));
    render(<Teams />);
    fireEvent.click(await screen.findByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('teams'));
  });
});
