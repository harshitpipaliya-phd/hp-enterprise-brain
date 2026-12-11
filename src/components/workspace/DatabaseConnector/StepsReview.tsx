import { Notice } from './parts';
import { groupIssues, humanizeCode } from './helpers';
import type { Issue, PreviewResponse, Validation } from '../../../api/dbConnector';

const cell = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** Step 7: what would be imported, with sensitive values already masked by the server. */
export function PreviewStep({ preview, fresh, busy }: { preview: PreviewResponse | null; fresh: boolean; busy: boolean }) {
  if (busy) return <p className="dbc-muted" aria-live="polite">Reading a safe sample from your database…</p>;
  if (!preview) return <Notice tone="warn">No preview yet.</Notice>;
  return (
    <div className="dbc">
      {!fresh && <Notice tone="warn">The mapping changed after this preview. Run the preview again.</Notice>}
      {preview.source_organization && (
        <Notice tone="info">Organization: <strong>{preview.source_organization.label ?? preview.source_organization.name ?? preview.source_organization.mode}</strong>{preview.source_organization.value ? <> — <span className="dbc-mono">{preview.source_organization.table}.{preview.source_organization.pk_column} = {preview.source_organization.value}</span></> : null}</Notice>
      )}
      {preview.tables.map((t) => (
        <div key={t.table} className="dbc-row" data-bad={t.errors.length > 0}>
          <div className="dbc-row-head"><strong>{t.table}</strong><span className="dbc-muted">{t.domain} · {t.sync_mode === 'incremental' ? 'incremental' : 'full refresh'} · {t.count == null ? 'count unavailable' : `${t.count.toLocaleString()} rows`}</span></div>
          <div className="dbc-mono">Filter: {t.filter || '(none)'}</div>
          {t.excluded_columns.length > 0 && <div className="dbc-muted">Not imported: {t.excluded_columns.join(', ')}</div>}
          {t.errors.map((e) => <Notice key={e.code + e.message} tone="crit">{e.message}</Notice>)}
          {t.warnings.map((w) => <Notice key={w.code + w.message} tone="warn">{w.message}</Notice>)}
          {t.sample.length > 0 ? (
            <div className="dbc-table-wrap"><table><thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{t.sample.map((row, i) => <tr key={i}>{t.columns.map((c) => <td key={c}>{cell(row[c])}</td>)}</tr>)}</tbody></table></div>
          ) : <p className="dbc-muted">No sample rows.</p>}
        </div>
      ))}
    </div>
  );
}

function IssueGroup({ issues, tone }: { issues: Issue[]; tone: 'crit' | 'warn' }) {
  return (
    <>
      {Object.entries(groupIssues(issues)).map(([table, list]) => (
        <div key={table} className="dbc-alert" data-tone={tone} role={tone === 'crit' ? 'alert' : undefined}>
          <div><strong>{table}</strong><ul>{list.map((i) => <li key={i.code + i.message}>{i.message} <span className="dbc-muted">({humanizeCode(i.code)})</span></li>)}</ul></div>
        </div>
      ))}
    </>
  );
}

/** Step 8: server validation, grouped by table. Blocking errors stop the wizard. */
export function ValidationStep({ validation, fresh }: { validation: Validation | null; fresh: boolean }) {
  if (!validation) return <Notice tone="warn">Run the preview first.</Notice>;
  return (
    <div className="dbc" aria-live="polite">
      {!fresh && <Notice tone="warn">The mapping changed after the last preview; these results may be out of date.</Notice>}
      {validation.errors.length === 0 ? <Notice tone="good">No blocking problems found.</Notice> : <><Notice tone="crit">{validation.errors.length} problem(s) must be fixed before you can continue.</Notice><IssueGroup issues={validation.errors} tone="crit" /></>}
      {validation.warnings.length > 0 && <><h4>Warnings</h4><IssueGroup issues={validation.warnings} tone="warn" /></>}
    </div>
  );
}
