import { useEffect, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { dbConnectorApi } from '../../../api/dbConnector';
import type { OrgRow, OrganizationsResponse } from '../../../api/dbConnector';
import { ErrorBanner, Field, Notice } from './parts';
import { errorInfo, type ErrorInfo } from './helpers';
import type { WizardCtx } from './wizardTypes';

/** Step 2: find the organization row inside the source database. Selection is always by identifier. */
export function OrgDiscoveryStep({ ctx }: { ctx: WizardCtx }) {
  const { schema, mapping, connection } = ctx;
  const so = mapping.source_organization;
  const [search, setSearch] = useState('');
  const [data, setData] = useState<OrganizationsResponse | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const table = schema.tables.find((t) => t.name === so?.table);

  const setSource = (patch: Partial<NonNullable<typeof so>>) => ctx.edit((m) => ({
    ...m, source_organization: { table: '', pk_column: '', name_column: '', value: '', ...m.source_organization, ...patch },
  }));
  const pickCandidate = (t: string) => {
    const c = schema.organization_tables.find((x) => x.table === t);
    const st = schema.tables.find((x) => x.name === t);
    ctx.edit((m) => ({ ...m, source_organization: { table: t, pk_column: c?.pk_column ?? st?.primary_key[0] ?? '', name_column: c?.name_column ?? '', value: '' } }));
    ctx.setOrgName(''); ctx.setOrgConfirmed(false); ctx.setRelated(null); setData(null);
  };

  const ready = !!(so?.table && so.pk_column && so.name_column);
  useEffect(() => {
    if (!ready || !so) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const r = await dbConnectorApi.organizations(connection.id, { table: so.table, pk_column: so.pk_column, name_column: so.name_column, search: search.trim() || undefined });
        if (!cancelled) { setData(r); setError(null); }
      } catch (e) { if (!cancelled) setError(errorInfo(e)); } finally { if (!cancelled) setLoading(false); }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(t); };
  }, [ready, so?.table, so?.pk_column, so?.name_column, search, connection.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = async (o: OrgRow) => {
    setSource({ value: String(o.value) });
    ctx.setOrgName(o.name); ctx.setOrgConfirmed(false); ctx.setRelated(null);
    try { ctx.setRelated((await dbConnectorApi.related(connection.id, String(o.value))).related ?? []); } catch { ctx.setRelated([]); }
  };

  if (mapping.mode === 'single_tenant') return <Notice tone="info">This mapping is in single-tenant mode, so no organization needs to be found in the source. Switch back in step 3 to select one.</Notice>;

  return (
    <div className="dbc-form">
      <div className="wide"><p className="dbc-muted">Tell us which table lists the organizations in this database, then pick yours. We identify it by its identifier value, never by name alone.</p></div>
      <Field label="Organization table" hint={schema.organization_tables.length ? 'Suggested tables are listed first.' : 'No obvious organization table was found; choose one.'}>
        <select value={so?.table ?? ''} onChange={(e) => pickCandidate(e.target.value)}>
          <option value="">Select a table…</option>
          {schema.organization_tables.map((c) => <option key={c.table} value={c.table}>{c.table} (suggested, score {Math.round(c.score * 100) / 100})</option>)}
          {schema.tables.filter((t) => !schema.organization_tables.some((c) => c.table === t.name)).map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
        </select>
      </Field>
      <Field label="Identifier (primary key) column">
        <select value={so?.pk_column ?? ''} onChange={(e) => setSource({ pk_column: e.target.value, value: '' })} disabled={!table}>
          <option value="">Select…</option>{table?.columns.map((c) => <option key={c.name}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Name column">
        <select value={so?.name_column ?? ''} onChange={(e) => setSource({ name_column: e.target.value })} disabled={!table}>
          <option value="">Select…</option>{table?.columns.map((c) => <option key={c.name}>{c.name}</option>)}
        </select>
      </Field>
      {so?.table && schema.organization_tables.find((c) => c.table === so.table)?.reasons.length ? <div className="wide dbc-muted">Why suggested: {schema.organization_tables.find((c) => c.table === so.table)!.reasons.join('; ')}</div> : null}
      {ready && (
        <>
          <div className="wide"><Field label="Search organizations by name or identifier"><div className="dbc-actions"><Search size={14} aria-hidden /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} /></div></Field></div>
          <div className="wide"><ErrorBanner error={error} /></div>
          <div className="wide" aria-live="polite">
            {loading && <p className="dbc-muted">Loading…</p>}
            {data && !loading && data.organizations.length === 0 && <p className="dbc-muted">No organizations match.</p>}
            {data?.truncated && <p className="dbc-muted">Only the first results are shown. Narrow your search.</p>}
          </div>
          <div className="wide dbc-list" role="list">
            {data?.organizations.map((o) => (
              <div key={o.value} role="listitem" className="dbc-row" data-selected={String(o.value) === so?.value}>
                <div className="dbc-row-head">
                  <div><span className="dbc-id">ID {o.value}</span> <strong>{o.name}</strong></div>
                  <button type="button" className="dbc-btn" aria-pressed={String(o.value) === so?.value} onClick={() => void select(o)}>{String(o.value) === so?.value ? 'Selected' : 'Select'}</button>
                </div>
                {o.similar_name_count > 0 && <div className="dbc-alert" data-tone="warn"><AlertTriangle size={14} aria-hidden /><div>{o.similar_name_count} other organization(s) have a very similar name. Check the identifier.</div></div>}
              </div>
            ))}
          </div>
          {so?.value && ctx.related && (
            <div className="wide dbc-alert" data-tone="info" aria-live="polite">
              <div><strong>Related records for ID {so.value}</strong>
                {ctx.related.length === 0 ? <p>None found.</p> : <ul>{ctx.related.map((r) => <li key={`${r.table}.${r.column}`}>{r.table}.{r.column}: {r.rows == null ? 'count unavailable' : r.rows.toLocaleString()}</li>)}</ul>}</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Step 3: explicit confirmation of the exact identifier, or an explicit single-tenant declaration. */
export function OrgSelectionStep({ ctx }: { ctx: WizardCtx }) {
  const { mapping, edit } = ctx;
  const so = mapping.source_organization;
  const single = mapping.mode === 'single_tenant';
  return (
    <div className="dbc-form">
      <div className="wide dbc-modes" role="group" aria-label="Database type">
        <button type="button" aria-pressed={!single} onClick={() => { edit((m) => ({ ...m, mode: 'multi_tenant', single_tenant_confirmed: false })); }}>Several organizations</button>
        <button type="button" aria-pressed={single} onClick={() => { edit((m) => ({ ...m, mode: 'single_tenant', single_tenant_confirmed: false })); ctx.setOrgConfirmed(false); }}>Single-tenant database</button>
      </div>
      {single ? (
        <>
          <Notice tone="warn">In single-tenant mode nothing is filtered by organization. Only choose this if the whole database belongs to one organization.</Notice>
          <label className="dbc-check wide">
            <input type="checkbox" checked={mapping.single_tenant_confirmed} onChange={(e) => edit((m) => ({ ...m, single_tenant_confirmed: e.target.checked }))} />
            <span>This database contains ONLY this organization&apos;s data</span>
          </label>
        </>
      ) : so?.value ? (
        <>
          <div className="wide dbc-row" data-selected="true">
            <span className="dbc-muted">You are importing data for</span>
            <div className="dbc-id">{so.table}.{so.pk_column} = “{so.value}”</div>
            <strong>{ctx.orgName || '(name not loaded)'}</strong>
            {ctx.related && <span className="dbc-muted">{ctx.related.filter((r) => (r.rows ?? 0) > 0).length} related table(s) hold records for this identifier.</span>}
          </div>
          <label className="dbc-check wide">
            <input type="checkbox" checked={ctx.orgConfirmed} onChange={(e) => ctx.setOrgConfirmed(e.target.checked)} />
            <span>I confirm the identifier <strong>{so.value}</strong> is exactly the organization whose data should be imported.</span>
          </label>
        </>
      ) : <Notice tone="warn">No organization is selected yet. Go back to step 2 and select one by its identifier.</Notice>}
    </div>
  );
}
