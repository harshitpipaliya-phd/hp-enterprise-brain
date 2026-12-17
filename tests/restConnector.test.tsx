import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';

const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), test: vi.fn(), sync: vi.fn(), rotateWebhook: vi.fn() }));
vi.mock('../src/api/restConnector', () => ({ restConnectorApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import RestApi from '../src/components/workspace/DatabaseConnector/RestApi';

const conn = (o = {}) => ({
  id: 'r1', name: 'CRM', base_url: 'https://api.example.com/v1', auth_type: 'bearer', auth_header_name: null, has_secret: true,
  request_path: '/contacts', query_params: {}, records_path: 'data', id_field: 'id', updated_field: null, since_param: null,
  pagination_type: 'none', pagination_params: {}, field_map: { id: 'ext_id' }, webhook_enabled: false, webhook_url: null,
  status: 'connected', status_message: null, last_sync_at: null, last_sync_status: null, last_sync_message: null, record_count: 12, created_date: null, ...o,
});

describe('RestApi screen', () => {
  beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));

  it('shows the empty state, and an error with retry', async () => {
    api.list.mockResolvedValueOnce({ connections: [] });
    const { unmount } = render(<RestApi />);
    expect(await screen.findByText('No REST connections yet')).toBeInTheDocument();
    unmount();

    api.list.mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce({ connections: [conn()] });
    render(<RestApi />);
    expect(await screen.findByText('network down')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('CRM')).toBeInTheDocument();
  });

  it('explains the pending migration instead of an error', async () => {
    api.list.mockRejectedValue(new ApiError('x', { status: 409, statusText: '', url: '', method: 'GET', responseText: '', responseJson: { error: 'migration_pending', message: 'x' } }));
    render(<RestApi />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });

  it('shows the webhook secret once after enabling, then never again', async () => {
    api.list.mockResolvedValue({ connections: [conn()] });
    api.update.mockResolvedValue({
      connection: conn({ webhook_enabled: true, webhook_url: 'https://eb.example/api/v1/webhooks/rest/r1' }),
      webhook: { url: 'https://eb.example/api/v1/webhooks/rest/r1', secret: 'whsec_abc123', shown_once: true },
    });
    render(<RestApi />);
    fireEvent.click(await screen.findByRole('button', { name: 'Enable webhook' }));
    expect(await screen.findByText('whsec_abc123')).toBeInTheDocument();
    expect(api.update).toHaveBeenCalledWith('r1', { webhook_enabled: true });
    fireEvent.click(screen.getByRole('button', { name: 'I have saved the secret' }));
    await waitFor(() => expect(screen.queryByText('whsec_abc123')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Rotate secret/ })).toBeInTheDocument();
  });

  it('tests, maps fields and saves; the secret is sent once and masked by default', async () => {
    api.list.mockResolvedValue({ connections: [] });
    api.create.mockResolvedValue({ connection: conn({ has_secret: true, field_map: {} }) });
    api.update.mockResolvedValue({ connection: conn() });
    api.test.mockResolvedValue({ ok: true, status: 200, record_count_in_page: 2, detected_fields: ['id', 'name'], sample: [{ id: '1', name: 'Ann' }] });
    render(<RestApi />);
    fireEvent.click(await screen.findByRole('button', { name: /Add REST connection/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'CRM' } });
    fireEvent.change(screen.getByLabelText(/^Base URL/), { target: { value: 'https://api.example.com/v1' } });
    fireEvent.change(screen.getByLabelText('Authentication'), { target: { value: 'bearer' } });
    const secret = screen.getByLabelText('Secret') as HTMLInputElement;
    expect(secret.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show secret' }));
    expect(secret.type).toBe('text');
    fireEvent.change(secret, { target: { value: 'tok_123' } });
    fireEvent.click(screen.getByRole('button', { name: /Test connection/ }));

    const sample = await screen.findByRole('table', { name: 'Sample records' });
    expect(within(sample).getByText('Ann')).toBeInTheDocument();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ auth_secret: 'tok_123', base_url: 'https://api.example.com/v1' }));
    const map = screen.getByRole('table', { name: 'Field mapping' });
    fireEvent.change(within(map).getByLabelText('Column for name'), { target: { value: 'full_name' } });
    fireEvent.click(within(map).getByLabelText('Store id'));   // untick id

    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(api.update).toHaveBeenCalled());
    const [id, body] = api.update.mock.calls[0];
    expect(id).toBe('r1');
    expect(body.field_map).toEqual({ name: 'full_name' });
    expect(body.auth_secret).toBeUndefined();   // cleared after the first save: never re-sent
  });

  it('deletes only after confirmation', async () => {
    api.list.mockResolvedValue({ connections: [conn()] });
    api.remove.mockResolvedValue({ deleted: true });
    render(<RestApi />);
    fireEvent.click(await screen.findByRole('button', { name: /Delete/ }));
    expect(api.remove).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('r1'));
  });
});
