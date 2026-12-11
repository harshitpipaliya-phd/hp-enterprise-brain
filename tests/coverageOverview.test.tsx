import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CoverageOverview from '../src/components/workspace/CoverageOverview';
import { clearRequestCache } from '../src/api/client';

function report(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: '9',
    computedAt: '2026-12-01T10:00:00+00:00',
    sourceDiscovery: {
      universalEntities: { total: 3, mapped: 1, mappedEntities: ['students'], unmappedEntities: ['staff', 'courses'], coveragePct: 33.3 },
      configuredSources: [{ sourceKey: 'erp', displayName: 'ERP', sourceType: 'mysql', universalEntity: 'students', isActive: true, lastSyncedAt: '2026-01-01T00:00:00Z' }],
      configuredSourceCount: 1, activeSourceCount: 1,
    },
    recordProcessing: { supported: false, reason: 'No import job has been run for this tenant yet.', byStatus: {} },
    fieldCompleteness: { supported: false, reason: 'No operational records exist to measure field completeness over.', datasets: [] },
    dataQuality: { supported: false, reason: 'No import job has been run for this tenant yet.' },
    freshness: { datasets: [], configuredSources: [{ sourceKey: 'erp', lastSyncedAt: '2026-01-01T00:00:00Z', daysSinceLastSync: 300, isStale: true }], staleAfterDays: 7 },
    graphSparsity: { supported: false, reason: 'The graph backend could not be read: down', labels: [] },
    definitions: { sourceDiscovery: 'Universal entities def' },
    pipeline: {
      stages: [
        { key: 'source', label: 'Source', status: 'ok', summary: 'Source configured', evidence: [{ label: 'Sources', value: 1 }] },
        { key: 'connection', label: 'Connection', status: 'broken', summary: 'Cannot connect', evidence: [{ label: 'Rows', value: 0 }, { label: 'Last error', value: null }, { label: 'Host', value: 'db1' }] },
        { key: 'mapping', label: 'Schema/Mapping', status: 'attention', summary: 'Partly mapped', evidence: [] },
        { key: 'import', label: 'Import', status: 'pending', summary: 'Running', evidence: [] },
        { key: 'storage', label: 'Brain Storage', status: 'unverified', summary: 'Not checked', evidence: [] },
        { key: 'intelligence', label: 'Intelligence', status: 'not_configured', summary: 'Nothing yet', evidence: [] },
        { key: 'graph', label: 'Graph', status: 'not_applicable', summary: 'Skipped', evidence: [] },
        { key: 'api', label: 'API', status: 'ok', summary: 'Serving', evidence: [] },
      ],
      health: { healthy: 2, attention: 1, broken: 1, pending: 1, unverified: 1, notApplicable: 1, countedStages: 7, totalStages: 8, basis: 'Counted stages only' },
    },
    ...overrides,
  };
}

function mockFetch(handler: () => { ok: boolean; status: number; body: unknown }) {
  const fn = vi.fn(async () => {
    const r = handler();
    return {
      ok: r.ok, status: r.status,
      headers: { get: () => 'application/json' },
      json: async () => r.body,
      text: async () => JSON.stringify(r.body),
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

beforeEach(() => {
  sessionStorage.setItem('accessToken', 'test-token');
  clearRequestCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe('CoverageOverview', () => {
  it('shows a loading state first', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<CoverageOverview tenantId="9" />);
    expect(screen.getByRole('status', { name: /loading coverage/i })).toBeInTheDocument();
  });

  it('shows an error and recovers on retry', async () => {
    let fail = true;
    mockFetch(() => (fail ? { ok: false, status: 500, body: { message: 'boom' } } : { ok: true, status: 200, body: report() }));
    render(<CoverageOverview tenantId="9" />);
    expect(await screen.findByText('Failed to load')).toBeInTheDocument();
    fail = false;
    clearRequestCache();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText(/stages healthy/i)).toBeInTheDocument();
  });

  it('renders pipeline statuses as text and the health summary', async () => {
    mockFetch(() => ({ ok: true, status: 200, body: report() }));
    render(<CoverageOverview tenantId="9" />);
    const stepper = await screen.findByRole('list', { name: /pipeline stages/i });
    for (const label of ['Healthy', 'Broken', 'Needs attention', 'Processing', 'Unverified', 'Not configured', 'Not applicable']) {
      expect(within(stepper).getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(within(stepper).getByText('Frontend')).toBeInTheDocument();
    expect(screen.getByText(/of 7/)).toBeInTheDocument();
    expect(stepper.textContent).not.toContain('%');
  });

  it('renders null evidence as Not available and numeric 0 as 0', async () => {
    mockFetch(() => ({ ok: true, status: 200, body: report() }));
    render(<CoverageOverview tenantId="9" />);
    const stepper = await screen.findByRole('list', { name: /pipeline stages/i });
    const btn = within(stepper).getByText('Connection').closest('button')!;
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    const rows = within(stepper).getByText('Rows').closest('div')!;
    expect(rows.textContent).toContain('0');
    expect(rows.textContent).not.toContain('Not available');
    expect(within(stepper).getByText('Last error').closest('div')!.textContent).toContain('Not available');
  });

  it('shows the reason for unsupported axes, not zero', async () => {
    mockFetch(() => ({ ok: true, status: 200, body: report() }));
    render(<CoverageOverview tenantId="9" />);
    await screen.findByRole('list', { name: /pipeline stages/i });
    fireEvent.click(screen.getByRole('button', { name: /^Imports/ }));
    expect(screen.getByText('No import job has been run for this tenant yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Graph$/ }));
    expect(screen.getByText(/graph backend could not be read/)).toBeInTheDocument();
  });

  it('notes when the server has no pipeline detail', async () => {
    mockFetch(() => ({ ok: true, status: 200, body: report({ pipeline: undefined }) }));
    render(<CoverageOverview tenantId="9" />);
    expect(await screen.findByText('Pipeline detail not available from this server version.')).toBeInTheDocument();
  });

  it('refresh requests fresh=1', async () => {
    const fn = mockFetch(() => ({ ok: true, status: 200, body: report() }));
    render(<CoverageOverview tenantId="9" />);
    await screen.findByText(/stages healthy/i);
    fireEvent.click(screen.getByRole('button', { name: /refresh/i }));
    await waitFor(() => expect(fn.mock.calls.some((c) => String((c as unknown[])[0]).includes('fresh=1'))).toBe(true));
  });
});
