import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ConnectorHero from '../src/components/workspace/DatabaseConnector/ConnectorHero';
import { CATALOG, CATEGORIES, filterCatalog } from '../src/components/workspace/DatabaseConnector/catalog';
import { summarize } from '../src/components/workspace/DatabaseConnector/ConnectorHub';
import type { DbConnection } from '../src/api/dbConnector';

const conn = (o: Partial<DbConnection>) => ({ status: 'connected', record_count: 0, last_sync_at: null, last_sync_status: null, ...o }) as DbConnection;

describe('connector UI', () => {
  it('hero shows the target organization and fires add', () => {
    const onAdd = vi.fn();
    render(<ConnectorHero orgName="Acme" orgId="42" onAdd={onAdd} />);
    expect(screen.getByText('Acme')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add Connection/ }));
    expect(onAdd).toHaveBeenCalled();
  });
  it('catalogue search and filters work, and planned items are never functional', () => {
    expect(filterCatalog(CATALOG, 'postgres', 'all', 'all').map((i) => i.id)).toEqual(['pgsql']);
    expect(CATALOG.length).toBeGreaterThan(8);
    expect(new Set(CATALOG.map((i) => i.id)).size).toBe(CATALOG.length);
    expect(filterCatalog(CATALOG, '', 'databases', 'implemented').every((i) => i.status === 'implemented' && i.opens)).toBe(true);
    expect(CATALOG.filter((i) => i.status === 'planned').every((i) => !i.opens && !i.driver)).toBe(true);
    expect(filterCatalog(CATALOG, 'google drive', 'all', 'all').map((i) => [i.id, i.opens])).toEqual([['gdrive', 'drive']]);
    expect(filterCatalog(CATALOG, 'zzz', 'all', 'all')).toEqual([]);
  });
  it('metrics come only from the connection list', () => {
    const s = summarize([conn({ record_count: 5, last_sync_at: '2026-01-02' }), conn({ status: 'failed', record_count: 7, last_sync_at: '2026-01-03', last_sync_status: 'running' })]);
    expect(s).toMatchObject({ connected: 1, failed: 1, active: 1, records: 12, lastSync: '2026-01-03' });
    const d = { status: 'reauthorize', record_count: 4, last_sync_at: '2026-02-01', last_sync_status: 'running' } as never;
    expect(summarize([], d)).toMatchObject({ connected: 0, failed: 1, active: 1, records: 4, lastSync: '2026-02-01' });
    expect(summarize([]).lastSync).toBeNull();
  });
});

describe('connector type dropdown', () => {
  it('every connector belongs to a listed type and the filter narrows by it', () => {
    const ids = new Set(CATEGORIES.map((c) => c.id));
    expect(CATALOG.every((i) => ids.has(i.category))).toBe(true);
    const comms = filterCatalog(CATALOG, '', 'communication', 'all').map((i) => i.id);
    expect(comms).toEqual(expect.arrayContaining(['gmail', 'outlook', 'slack', 'teams']));
    expect(comms).not.toContain('mysql');
    expect(CATALOG.filter((i) => i.status === 'planned').every((i) => i.priority)).toBe(true);
    expect(CATALOG.every((i) => i.status === 'implemented' && Boolean(i.opens))).toBe(true);
  });
});
