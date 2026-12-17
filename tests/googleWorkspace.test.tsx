import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GwsConnection, GwsState } from '../src/api/googleWorkspace';

const api = vi.hoisted(() => ({
  state: vi.fn(), connect: vi.fn(), labels: vi.fn(), setGmailScope: vi.fn(), calendars: vi.fn(), setCalendarScope: vi.fn(), sync: vi.fn(), disconnect: vi.fn(),
}));
const driveApi = vi.hoisted(() => ({ saveCredentials: vi.fn() }));
vi.mock('../src/api/googleWorkspace', () => ({ googleWorkspaceApi: api }));
vi.mock('../src/api/googleDrive', () => ({ googleDriveApi: driveApi }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import Gmail from '../src/components/workspace/DatabaseConnector/Gmail';
import GoogleCalendar from '../src/components/workspace/DatabaseConnector/GoogleCalendar';
import { ApiError } from '../src/api/client';

const conn = (o: Partial<GwsConnection> = {}): GwsConnection => ({
  id: 'g1', service: 'gmail', account_email: 'ada@school.example', account_name: 'Ada', scope: null, status: 'connected', status_message: null,
  last_sync_at: null, last_sync_status: null, last_sync_message: null, record_count: null, created_date: null, ...o,
});
const state = (o: Partial<GwsState> = {}): GwsState => ({
  ready: true, configured: true, credentials: { source: 'app', client_id: 'gapp-1' }, redirect_uri: 'http://x/api/v1/google-workspace/callback',
  services: { gmail: null, calendar: null }, ...o,
});
const unconfigured = () => state({ configured: false, credentials: { source: null, client_id: null } });

beforeEach(() => { Object.values({ ...api, ...driveApi }).forEach((f) => f.mockReset()); });
afterEach(() => vi.restoreAllMocks());

describe('Gmail and Calendar screens', () => {
  it('asks for the Google app keys through the Drive endpoint, never renders the secret back, then offers sign-in', async () => {
    api.state.mockResolvedValueOnce(unconfigured()).mockResolvedValue(state());
    driveApi.saveCredentials.mockResolvedValue({});
    render(<Gmail />);
    expect(await screen.findByText('Enter your Google app keys')).toBeInTheDocument();
    expect(screen.getByText('http://x/api/v1/google-workspace/callback')).toBeInTheDocument();
    const save = screen.getByRole('button', { name: /Save and continue/ });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: 'cid.apps.googleusercontent.com' } });
    fireEvent.change(screen.getByLabelText('Client secret'), { target: { value: 'GOCSPX-secret-1' } });
    fireEvent.click(save);
    await waitFor(() => expect(driveApi.saveCredentials).toHaveBeenCalledWith('cid.apps.googleusercontent.com', 'GOCSPX-secret-1'));
    expect(await screen.findByRole('button', { name: /Sign in with Google/ })).toBeInTheDocument();
    expect(screen.queryByText(/GOCSPX-secret-1/)).toBeNull();
    expect(screen.queryByDisplayValue('GOCSPX-secret-1')).toBeNull();
  });

  it('starts sign-in for the right service, and shows the migration notice and callback notices plainly', async () => {
    api.state.mockResolvedValue(state());
    api.connect.mockResolvedValue({ url: 'about:blank#google' });
    const first = render(<GoogleCalendar callback={{ status: 'error', reason: 'authorization_failed' }} />);
    expect(await screen.findByText(/Google sign-in could not be completed/)).toBeInTheDocument();
    expect(screen.getByText(/did not complete the sign-in/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /Sign in with Google/ }));
    await waitFor(() => expect(api.connect).toHaveBeenCalledWith('calendar'));
    first.unmount();

    api.state.mockRejectedValue(new ApiError('x', { status: 409, statusText: 'Conflict', responseJson: { error: 'migration_pending', message: 'x' } } as never));
    render(<Gmail />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
    expect(screen.getByText(/php artisan migrate/)).toBeInTheDocument();
  });

  it('keeps sync off until labels are chosen, caps the label list at 10, and saves the scope', async () => {
    const labels = Array.from({ length: 12 }, (_, i) => ({ id: `L${i}`, name: `Label ${i}`, type: 'user' }));
    api.state.mockResolvedValue(state({ services: { gmail: conn(), calendar: null } }));
    api.labels.mockResolvedValue({ labels });
    api.setGmailScope.mockResolvedValue(conn({ scope: { label_ids: ['L0'], label_names: { L0: 'Label 0' }, days_back: 180 } }));
    render(<Gmail />);
    expect((await screen.findAllByText('ada@school.example')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Sync now/ })).toBeDisabled();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Choose scope/ }));
    for (let i = 0; i < 10; i++) fireEvent.click(await screen.findByRole('checkbox', { name: `Label ${i}` }));
    expect(screen.getByText('10 of 10 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Label 10' })).toBeDisabled();
    for (let i = 1; i < 10; i++) fireEvent.click(screen.getByRole('checkbox', { name: `Label ${i}` }));
    expect(screen.getByText(/Read-only: nothing in Gmail is ever changed/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: '180 days' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use this scope' }));
    await waitFor(() => expect(api.setGmailScope).toHaveBeenCalledWith({ label_ids: ['L0'], days_back: 180 }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Sync now/ })).toBeEnabled());
  });

  it('lets the admin pick calendars (max 5) and saves them', async () => {
    const cals = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}@x.test`, name: `Cal ${i}`, primary: i === 0 }));
    api.state.mockResolvedValue(state({ services: { gmail: null, calendar: conn({ service: 'calendar' }) } }));
    api.calendars.mockResolvedValue({ calendars: cals });
    api.setCalendarScope.mockResolvedValue(conn({ service: 'calendar', scope: { calendar_ids: ['c0@x.test'], days_back: 90 } }));
    render(<GoogleCalendar />);
    fireEvent.click(await screen.findByRole('button', { name: /Choose scope/ }));
    for (let i = 0; i < 5; i++) fireEvent.click(await screen.findByRole('checkbox', { name: `Cal ${i}` }));
    expect(screen.getByRole('checkbox', { name: 'Cal 5' })).toBeDisabled();
    for (let i = 1; i < 5; i++) fireEvent.click(screen.getByRole('checkbox', { name: `Cal ${i}` }));
    expect(within(screen.getByRole('note', { name: 'Privacy' })).getByText(/Private events are skipped/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use this scope' }));
    await waitFor(() => expect(api.setCalendarScope).toHaveBeenCalledWith({ calendar_ids: ['c0@x.test'], days_back: 90 }));
  });

  it('starts a sync once a scope exists, and shows the honest skip note from the last sync', async () => {
    const scoped = conn({ scope: { label_ids: ['INBOX'], label_names: { INBOX: 'INBOX' }, days_back: 90 }, last_sync_status: 'success', last_sync_at: '2026-12-01 10:00:00', record_count: 12, last_sync_message: 'Skipped: 1 draft.' });
    api.state.mockResolvedValue(state({ services: { gmail: scoped, calendar: null } }));
    api.sync.mockResolvedValue({ ...scoped, status: 'syncing', last_sync_status: 'running' });
    render(<Gmail />);
    expect(await screen.findByText('Skipped: 1 draft.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('gmail'));
    expect(await screen.findByRole('status', { name: 'Sync in progress' })).toBeInTheDocument();
  });

  it('asks to reconnect when access was revoked, and confirms before disconnecting', async () => {
    api.state.mockResolvedValue(state({ services: { gmail: conn({ status: 'reauthorize', status_message: 'Google access was revoked or expired.' }), calendar: null } }));
    api.disconnect.mockResolvedValue({ disconnected: true });
    render(<Gmail />);
    expect(await screen.findByText(/Google access expired or was revoked/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }));
    expect(await screen.findByText('Disconnect Gmail?')).toBeInTheDocument();
    expect(api.disconnect).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Disconnect' }).at(-1)!);
    await waitFor(() => expect(api.disconnect).toHaveBeenCalledWith('gmail'));
  });
});
