import { Fragment, useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { dbConnectorApi } from '../../../api/dbConnector';
import type { DbConnection, SyncRun } from '../../../api/dbConnector';
import { ErrorBanner, Pill } from './parts';
import { errorInfo, formatDate, formatDuration, type ErrorInfo } from './helpers';

const active = (r: SyncRun) => r.status === 'queued' || r.status === 'running';

export default function SyncHistory({ connection, onBack }: { connection: DbConnection; onBack: () => void }) {
  const [runs, setRuns] = useState<SyncRun[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setRuns((await dbConnectorApi.syncRuns(connection.id)).runs ?? []); setError(null); } catch (e) { setError(errorInfo(e)); }
  }, [connection.id]);

  useEffect(() => { void load(); }, [load]);
  const polling = !!runs?.some(active);
  useEffect(() => {
    if (!polling) return;
    const t = window.setInterval(() => { void load(); }, 3000);
    return () => window.clearInterval(t);
  }, [polling, load]);

  return (
    <section className="dbc-card" aria-label="Sync history">
      <div className="dbc-head">
        <div><h3>Sync history — {connection.name}</h3><p>{polling ? 'A sync is in progress. This list refreshes every few seconds.' : 'Most recent runs first.'}</p></div>
        <div className="dbc-actions"><button className="dbc-btn" onClick={() => void load()}><RefreshCw size={14} />Refresh</button><button className="dbc-btn" onClick={onBack}>Back</button></div>
      </div>
      <ErrorBanner error={error} />
      <div aria-live="polite">{runs === null && !error && <p className="dbc-muted">Loading…</p>}{runs?.length === 0 && <p className="dbc-muted">No syncs have run yet.</p>}</div>
      {!!runs?.length && (
        <div className="dbc-table-wrap">
          <table>
            <thead><tr><th /><th>Started</th><th>Organization</th><th>Tables</th><th>Imported</th><th>Updated</th><th>Skipped</th><th>Errors</th><th>Duration</th><th>Status</th></tr></thead>
            <tbody>
              {runs.map((r) => (
                <Fragment key={r.id}>
                  <tr>
                    <td><button className="dbc-btn" aria-expanded={open === r.id} aria-label="Toggle table details" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button></td>
                    <td>{formatDate(r.started_at ?? r.created_date)}</td>
                    <td>{r.source_org_label ?? r.source_org_value ?? '—'}</td>
                    <td>{r.tables_detail?.length ?? 0}</td>
                    <td>{r.records_imported}</td><td>{r.records_updated}</td><td>{r.records_skipped}</td><td>{r.error_count}</td>
                    <td>{formatDuration(r.duration_ms)}</td><td><Pill value={r.status} /></td>
                  </tr>
                  {open === r.id && (
                    <tr><td colSpan={10}>
                      {r.error_message && <div className="dbc-alert" data-tone="crit" role="alert"><div>{r.error_message}</div></div>}
                      {r.tables_detail?.length ? (
                        <table>
                          <thead><tr><th>Table</th><th>Mode</th><th>Status</th><th>Read</th><th>Imported</th><th>Updated</th><th>Skipped</th><th>Errors</th><th>Note</th></tr></thead>
                          <tbody>{r.tables_detail.map((t) => (
                            <tr key={t.table}><td>{t.table}</td><td>{t.mode ?? '—'}</td><td>{t.status ?? '—'}</td><td>{t.read ?? 0}</td><td>{t.imported ?? 0}</td><td>{t.updated ?? 0}</td><td>{t.skipped ?? 0}</td><td>{t.errors ?? 0}</td>
                              <td>{t.message ?? ''}{t.truncated ? ' (stopped at the safety limit)' : ''}</td></tr>
                          ))}</tbody>
                        </table>
                      ) : <p className="dbc-muted">No per-table detail was recorded.</p>}
                    </td></tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
