import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriveState } from '../src/api/googleDrive';

const api = vi.hoisted(() => ({ state: vi.fn(), connect: vi.fn(), folders: vi.fn(), chooseFolder: vi.fn(), saveCredentials: vi.fn(), clearCredentials: vi.fn(), sync: vi.fn(), disconnect: vi.fn() }));
vi.mock('../src/api/googleDrive', () => ({ googleDriveApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import GoogleDrive from '../src/components/workspace/DatabaseConnector/GoogleDrive';

const conn = (o = {}) => ({ id: 'c1', account_email: 'owner@school.example', folder_id: null, folder_name: null, status: 'connected', status_message: null,
  last_sync_at: null, last_sync_status: null, last_sync_message: null, record_count: 0, created_date: null, ...o });
const state = (o: Partial<DriveState> = {}): DriveState => ({ ready: true, configured: true, credentials: { source: 'app', client_id: 'mine.apps.googleusercontent.com', can_save: true }, redirect_uri: 'http://x/api/v1/google-drive/callback', connection: null, ...o });

describe('GoogleDrive screen', () => {
  beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));

  it('asks the admin to paste their Google keys in the app when none are set', async () => {
    api.state.mockResolvedValue(state({ configured: false, credentials: { source: null, client_id: null, can_save: true } }));
    render(<GoogleDrive />);
    expect(await screen.findByText('Connect your Google app')).toBeInTheDocument();
    expect(screen.getByLabelText('Steps')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save and continue/ })).toBeDisabled();
  });

  it('saves the pasted Google keys through the API and then offers sign-in', async () => {
    api.state.mockResolvedValue(state({ configured: false, credentials: { source: null, client_id: null, can_save: true } }));
    api.saveCredentials.mockResolvedValue(state());
    render(<GoogleDrive />);
    fireEvent.change(await screen.findByLabelText('Client ID'), { target: { value: 'abc.apps.googleusercontent.com' } });
    fireEvent.change(screen.getByLabelText('Client secret'), { target: { value: 'GOCSPX-12345678' } });
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/ }));
    await waitFor(() => expect(api.saveCredentials).toHaveBeenCalledWith('abc.apps.googleusercontent.com', 'GOCSPX-12345678'));
    expect(await screen.findByRole('button', { name: /Sign in with Google/ })).toBeInTheDocument();
  });

  it('explains the pending migration instead of showing an error', async () => {
    api.state.mockResolvedValue(state({ ready: false }));
    render(<GoogleDrive />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sign in with Google/ })).toBeNull();
  });

  it('offers sign-in when configured but not connected', async () => {
    api.state.mockResolvedValue(state());
    api.connect.mockResolvedValue({ auth_url: 'about:blank#google' });
    render(<GoogleDrive />);
    fireEvent.click(await screen.findByRole('button', { name: /Sign in with Google/ }));
    await waitFor(() => expect(api.connect).toHaveBeenCalled());
  });

  it('disables sync until a folder is chosen, then lets the user pick one', async () => {
    api.state.mockResolvedValue(state({ connection: conn() }));
    api.folders.mockResolvedValue({ parent: 'root', folders: [{ id: 'F1', name: 'Policies' }] });
    api.chooseFolder.mockResolvedValue({ connection: conn({ folder_id: 'F1', folder_name: 'Policies' }) });
    render(<GoogleDrive />);
    expect((await screen.findAllByText('owner@school.example')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Choose folder/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use this folder' }));
    await waitFor(() => expect(api.chooseFolder).toHaveBeenCalledWith('F1'));
    await waitFor(() => expect(screen.getByRole('button', { name: /Sync now/ })).toBeEnabled());
  });

  it('asks to reconnect when Google access was revoked, and confirms before disconnecting', async () => {
    api.state.mockResolvedValue(state({ connection: conn({ status: 'reauthorize', folder_id: 'F1', folder_name: 'Policies' }) }));
    render(<GoogleDrive />);
    expect(await screen.findByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }));
    expect(await screen.findByText('Disconnect Google Drive?')).toBeInTheDocument();
    expect(api.disconnect).not.toHaveBeenCalled();
  });
});
