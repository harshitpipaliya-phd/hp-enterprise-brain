import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import type { ExternalIntelService, ExternalIntelState } from '../src/api/externalIntel';

const api = vi.hoisted(() => ({
  state: vi.fn(),
  saveConfig: vi.fn(),
  clearCredentials: vi.fn(),
  sync: vi.fn(),
  disconnect: vi.fn(),
  worldBankIndicators: vi.fn(),
}));
vi.mock('../src/api/externalIntel', () => ({ externalIntelApi: api }));
vi.mock('../src/components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import GoogleSearchConnector from '../src/components/workspace/DatabaseConnector/GoogleSearchConnector';
import GoogleNewsConnector from '../src/components/workspace/DatabaseConnector/GoogleNewsConnector';
import WorldBankConnector from '../src/components/workspace/DatabaseConnector/WorldBankConnector';
import DataGovInConnector from '../src/components/workspace/DatabaseConnector/DataGovInConnector';
import McaConnector from '../src/components/workspace/DatabaseConnector/McaConnector';
import RbiConnector from '../src/components/workspace/DatabaseConnector/RbiConnector';
import SebiConnector from '../src/components/workspace/DatabaseConnector/SebiConnector';

const makeState = (service: ExternalIntelService, overrides: Partial<ExternalIntelState> = {}): ExternalIntelState => ({
  ready: true,
  service,
  source_type: service === 'gsearch' ? 'external_search' : service === 'gnews' ? 'external_news' : service,
  label: service,
  requires_api_key: service === 'gsearch' || service === 'datagovin' || service === 'mca',
  has_api_key: false,
  configured: false,
  daily_quota: service === 'gsearch' ? { date: '2026-12-18', used: 10, cap: 100, remaining: 90 } : null,
  feeds:
    service === 'rbi'
      ? [{ key: 'press_releases', label: 'RBI Press Releases', url: 'https://www.rbi.org.in/pressreleases_rss.xml' }]
      : service === 'sebi'
        ? [{ key: 'all', label: 'SEBI All Updates', url: 'https://www.sebi.gov.in/sebirss.xml' }]
        : null,
  connection: null,
  ...overrides,
});

describe('External Intelligence Connectors', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.worldBankIndicators.mockResolvedValue({
      indicators: [
        { code: 'NY.GDP.MKTP.CD', name: 'GDP (current US$)', topic: 'Economy', unit: 'USD', description: 'GDP' },
      ],
    });
  });

  it('shows migration_pending notice when backend returns ready: false or 409', async () => {
    api.state.mockResolvedValueOnce(makeState('gnews', { ready: false }));
    const { unmount } = render(<GoogleNewsConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
    expect(screen.getByText(/php artisan migrate/)).toBeInTheDocument();
    unmount();

    api.state.mockRejectedValueOnce(
      new ApiError('pending', {
        status: 409,
        statusText: 'Conflict',
        url: '',
        method: 'GET',
        responseText: '',
        responseJson: { error: 'migration_pending', message: 'pending' },
      }),
    );
    render(<SebiConnector />);
    expect(await screen.findByText('One-time update needed')).toBeInTheDocument();
  });

  it('supports write-only API key show/hide, watch topics, daily quota bar, and saving Google Search config', async () => {
    api.state.mockResolvedValue(makeState('gsearch'));
    api.saveConfig.mockResolvedValue(
      makeState('gsearch', {
        has_api_key: true,
        configured: true,
        connection: {
          id: 'c-1',
          service: 'gsearch',
          source_type: 'external_search',
          has_api_key: true,
          config: { cx: 'cx-001', topics: ['NBFC norms'] },
          daily_quota: { date: '2026-12-18', used: 10, cap: 100, remaining: 90 },
          status: 'configured',
          status_message: null,
          last_sync_at: null,
          last_sync_status: null,
          last_sync_message: null,
          record_count: 0,
          created_date: null,
        },
      }),
    );

    render(<GoogleSearchConnector />);
    expect(await screen.findByText(/10 \/ 100 used/)).toBeInTheDocument();

    const keyInput = screen.getByLabelText('Google API key') as HTMLInputElement;
    expect(keyInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show API key' }));
    expect(keyInput.type).toBe('text');
    fireEvent.change(keyInput, { target: { value: 'AIzaTestSecret' } });

    fireEvent.change(screen.getByLabelText(/Search Engine ID \(cx\)/), { target: { value: 'cx-001' } });
    fireEvent.change(screen.getByLabelText('Add watch topic'), { target: { value: 'NBFC norms' } });
    fireEvent.click(screen.getByRole('button', { name: /Add topic/ }));
    expect(screen.getByText('NBFC norms')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save configuration/ }));
    await waitFor(() =>
      expect(api.saveConfig).toHaveBeenCalledWith('gsearch', {
        api_key: 'AIzaTestSecret',
        config: { cx: 'cx-001', topics: ['NBFC norms'] },
      }),
    );
    expect(screen.queryByDisplayValue('AIzaTestSecret')).toBeNull();
  });

  it('clearly labels MCA as MCA Company Master Data (via data.gov.in) and not live MCA21', async () => {
    api.state.mockResolvedValue(makeState('mca'));
    render(<McaConnector />);
    expect(await screen.findByRole('heading', { name: 'MCA Company Master Data (via data.gov.in)' })).toBeInTheDocument();
    expect(screen.getByText(/NOT live MCA21 API/i)).toBeInTheDocument();
    expect(screen.getByText(/mca\.gov\.in is never scraped/i)).toBeInTheDocument();
  });

  it('searches and selects World Bank indicators and renders data.gov.in & RBI screens', async () => {
    api.state.mockResolvedValue(makeState('worldbank'));
    render(<WorldBankConnector />);
    const checkbox = await screen.findByRole('checkbox', { name: /GDP \(current US\$\)/ });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Save configuration/ }));

    await waitFor(() =>
      expect(api.saveConfig).toHaveBeenCalledWith('worldbank', {
        config: expect.objectContaining({
          indicators: ['NY.GDP.MKTP.CD'],
          countries: ['IND'],
        }),
      }),
    );

    api.state.mockResolvedValue(makeState('datagovin'));
    const { unmount } = render(<DataGovInConnector />);
    expect(await screen.findByRole('heading', { name: 'data.gov.in' })).toBeInTheDocument();
    unmount();

    api.state.mockResolvedValue(
      makeState('rbi', {
        configured: true,
        connection: {
          id: 'rbi-1',
          service: 'rbi',
          source_type: 'rbi',
          has_api_key: false,
          config: { feeds: ['press_releases'], topics: [] },
          daily_quota: null,
          status: 'connected',
          status_message: null,
          last_sync_at: '2026-12-18T10:00:00Z',
          last_sync_status: 'success',
          last_sync_message: '12 item(s) synced.',
          record_count: 12,
          created_date: null,
        },
      }),
    );
    api.sync.mockResolvedValue(
      makeState('rbi', {
        configured: true,
        connection: {
          id: 'rbi-1',
          service: 'rbi',
          source_type: 'rbi',
          has_api_key: false,
          config: { feeds: ['press_releases'], topics: [] },
          daily_quota: null,
          status: 'connected',
          status_message: null,
          last_sync_at: '2026-12-18T10:00:00Z',
          last_sync_status: 'running',
          last_sync_message: null,
          record_count: 12,
          created_date: null,
        },
      }),
    );
    api.disconnect.mockResolvedValue({ deleted: true });

    render(<RbiConnector />);
    fireEvent.click(await screen.findByRole('button', { name: /Sync now/ }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledWith('rbi'));

    fireEvent.click(screen.getByRole('button', { name: /Disconnect/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(api.disconnect).toHaveBeenCalledWith('rbi'));
  });
});
