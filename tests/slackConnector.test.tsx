import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SlackConnection, SlackState } from '../src/api/slack';

const api = vi.hoisted(() => ({
  state: vi.fn(), saveCredentials: vi.fn(), clearCredentials: vi.fn(), connect: vi.fn(), channels: vi.fn(), setScope: vi.fn(), sync: vi.fn(), disconnect: vi.fn(),
}));
vi.mock('../src/api/slack', () => ({ slackApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import Slack from '../src/components/workspace/DatabaseConnector/Slack';
import { ApiError } from '../src/api/client';

const conn = (o: Partial<SlackConnection> = {}): SlackConnection => ({
  id: 's1', service: 'slack', account_email: null, account_name: 'Acme Corp', scope: null, status: 'connected', status_message: null,
  last_sync_at: null, last_sync_status: null, last_sync_message: null, record_count: null, created_date: null, ...o,
});
const state = (o: Partial<SlackState> = {}): SlackState => ({
  ready: true, configured: true, credentials: { source: 'app', client_id: 'app-id-1', can_save: true },
  redirect_uri: 'http://x/api/v1/slack/callback', connection: null, ...o,
});
const unconfigured = () => state({ configured: false, credentials: { source: null, client_id: null, can_save: true } });
const scoped = { channel_ids: ['C1'], channel_names: { C1: 'general' }, days_back: 90 };
const channels = Array.from({ length: 22 }, (_, i) => ({ id: `C${i}`, name: i === 0 ? 'general' : `chan-${i}`, num_members: i === 21 ? null : 10 + i, is_member: i !== 3 }));

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

describe('Slack key form', () => {
  it('shows the setup steps with both bot scopes, saves keys, never renders the secret back, then offers Add to Slack', async () => {
    api.state.mockResolvedValue(unconfigured());
    api.saveCredentials.mockResolvedValue(state());
    render(<Slack />);
    expect(await screen.findByText('Connect your Slack app')).toBeInTheDocument();
    expect(screen.getByText('channels:read')).toBeInTheDocument();
    expect(screen.getByText('channels:history')).toBeInTheDocument();
    expect(screen.getByText('http://x/api/v1/slack/callback')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy/ })).toBeInTheDocument();
    const save = screen.getByRole('button', { name: /Save and continue/ });
    expect(save).toBeDisabled();
    const secret = screen.getByLabelText('Client secret');
    expect(secret).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secret).toHaveAttribute('type', 'text');
    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: '123.456' } });
    fireEvent.change(secret, { target: { value: 'sEcRet-value-1' } });
    fireEvent.click(save);
    await waitFor(() => expect(api.saveCredentials).toHaveBeenCalledWith('123.456', 'sEcRet-value-1'));
    expect(await screen.findByRole('button', { name: /Add to Slack/ })).toBeInTheDocument();
    expect(screen.queryByText(/sEcRet-value-1/)).toBeNull();
    expect(screen.queryByDisplayValue('sEcRet-value-1')).toBeNull();
    expect(screen.getByText('app-id-1')).toBeInTheDocument();
  });

  it('starts the OAuth sign-in when Add to Slack is pressed', async () => {
    api.state.mockResolvedValue(state());
    api.connect.mockResolvedValue({ url: 'about:blank#slack' });
    render(<Slack />);
    fireEvent.click(await screen.findByRole('button', { name: /Add to Slack/ }));
    await waitFor(() => expect(api.connect).toHaveBeenCalledTimes(1));
  });

  it('shows the plain migration notice when the state says so or the API answers 409 migration_pending', async () => {
    api.state.mockResolvedValue(state({ ready: false }));
    const first = render(<Slack />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
    expect(screen.getByText(/php artisan migrate/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add to Slack/ })).toBeNull();
    first.unmount();
    api.state.mockRejectedValue(new ApiError('x', { status: 409, statusText: 'Conflict', responseJson: { error: 'migration_pending', message: 'x' } } as never));
    render(<Slack />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });
});

describe('Slack screen', () => {
  it('limits the checklist to 20, filters by search, hints at channels the bot is not in, shows — for unknown members and saves days back', async () => {
    api.state.mockResolvedValue(state({ connection: conn() }));
    api.channels.mockResolvedValue({ channels });
    api.setScope.mockResolvedValue({ connection: conn({ scope: { channel_ids: ['C0'], days_back: 180 } }) });
    render(<Slack />);
    expect(await screen.findByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Choose channels/ }));
    expect(await screen.findByText('0 of 20 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use this scope' })).toBeDisabled();
    expect(screen.getAllByText(/Bot not a member/)).toHaveLength(1);
    expect(within(screen.getByRole('list', { name: 'Channels' })).getByText('—')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search channels'), { target: { value: 'gener' } });
    expect(screen.getByRole('checkbox', { name: 'general' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'chan-5' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Search channels'), { target: { value: '' } });

    for (let i = 0; i < 20; i++) fireEvent.click(screen.getByRole('checkbox', { name: i === 0 ? 'general' : `chan-${i}` }));
    expect(screen.getByText('20 of 20 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'chan-21' })).toBeDisabled();
    for (let i = 1; i < 20; i++) fireEvent.click(screen.getByRole('checkbox', { name: `chan-${i}` }));
    expect(screen.getByText('1 of 20 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'chan-21' })).toBeEnabled();

    fireEvent.click(screen.getByRole('radio', { name: '180 days' }));
    expect(screen.getByRole('radio', { name: '180 days' })).toHaveAttribute('aria-checked', 'true');
    const note = screen.getByRole('note', { name: 'Privacy' });
    expect(note).toHaveTextContent(/Public channels only/);
    expect(note).toHaveTextContent(/direct messages are never read/);
    expect(note).toHaveTextContent(/Files and attachments are never read/);
    expect(note).toHaveTextContent(/edited in Slack are re-imported/);
    expect(note).toHaveTextContent(/deleted in Slack are not removed/);
    fireEvent.click(screen.getByRole('button', { name: 'Use this scope' }));
    await waitFor(() => expect(api.setScope).toHaveBeenCalledWith({ channel_ids: ['C0'], days_back: 180 }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Sync now/ })).toBeEnabled());
  });

  it('shows an em dash, not 0, while the message count is unknown, and starts a sync', async () => {
    api.state.mockResolvedValue(state({ connection: conn({ scope: scoped }) }));
    api.sync.mockResolvedValue({ connection: conn({ scope: scoped, status: 'syncing' }) });
    render(<Slack />);
    expect(await screen.findByText('1 channel · last 90 days', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('Messages indexed').nextSibling).toHaveTextContent('—');
    const sync = screen.getByRole('button', { name: /Sync now/ });
    expect(sync).toBeEnabled();
    fireEvent.click(sync);
    await waitFor(() => expect(api.sync).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status', { name: 'Sync in progress' })).toBeInTheDocument();
  });

  it('asks to reconnect when access was revoked, and confirms before disconnecting', async () => {
    api.state.mockResolvedValue(state({ connection: conn({ status: 'reauthorize', scope: scoped }) }));
    api.disconnect.mockResolvedValue({});
    render(<Slack />);
    expect(await screen.findByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sync now/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }));
    expect(await screen.findByText('Disconnect Slack?')).toBeInTheDocument();
    expect(api.disconnect).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(api.disconnect).toHaveBeenCalledTimes(1));
  });

  it('explains a denied or failed sign-in from the callback without exposing anything', async () => {
    api.state.mockResolvedValue(state());
    const denied = render(<Slack callback={{ status: 'denied' }} />);
    expect(await screen.findByText(/cancelled or not allowed/)).toBeInTheDocument();
    denied.unmount();
    render(<Slack callback={{ status: 'error', reason: 'credentials_rejected' }} />);
    expect(await screen.findByText(/Slack rejected the Client ID or secret/)).toBeInTheDocument();
  });
});
