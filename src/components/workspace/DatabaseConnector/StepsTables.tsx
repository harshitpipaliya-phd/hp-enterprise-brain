import { useMemo, useState } from 'react';
import { Field, Notice } from './parts';
import { DOMAINS, FIELD_KEYS, SUBJECT_MEASURE_DOMAINS, defaultTableMapping, enabledTables, relationshipsFor, scopeIssue, tableKeyIssue } from './helpers';
import type { Domain, FieldKey, SchemaTable, TableMapping, TableScope, UserRelationship } from '../../../api/dbConnector';
import type { WizardCtx } from './wizardTypes';

function useTableEdit(ctx: WizardCtx) {
  return (name: string, fn: (t: TableMapping) => TableMapping) => ctx.edit((m) => (m.tables[name] ? { ...m, tables: { ...m.tables, [name]: fn(m.tables[name]) } } : m));
}
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** Step 4: choose tables, domain, columns and keys. */
export function TableSelectionStep({ ctx }: { ctx: WizardCtx }) {
  const [q, setQ] = useState('');
  const editTable = useTableEdit(ctx);
  const tables = useMemo(() => ctx.schema.tables.filter((t) => t.name.toLowerCase().includes(q.toLowerCase())), [ctx.schema, q]);
  const setEnabled = (t: SchemaTable, on: boolean) => ctx.edit((m) => ({ ...m, tables: { ...m.tables, [t.name]: on ? { ...(m.tables[t.name] ?? defaultTableMapping(t)), enabled: true } : { ...(m.tables[t.name] ?? defaultTableMapping(t)), enabled: false } } }));

  return (
    <div className="dbc">
      <Field label="Search tables"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`${ctx.schema.table_count} tables`} /></Field>
      <div className="dbc-list" role="list">
        {tables.map((t) => {
          const tm = ctx.mapping.tables[t.name];
          const on = !!tm?.enabled;
          const issue = on ? tableKeyIssue(tm, t) : null;
          const sensitive = new Set(t.sensitive_columns);
          return (
            <div key={t.name} role="listitem" className="dbc-row" data-selected={on} data-bad={!!issue}>
              <div className="dbc-row-head">
                <label className="dbc-check"><input type="checkbox" checked={on} onChange={(e) => setEnabled(t, e.target.checked)} /><strong>{t.name}</strong> <span className="dbc-muted">{t.type}</span></label>
                <span className="dbc-muted">
                  PK: {t.primary_key.length ? t.primary_key.join(', ') : 'none'} · {t.foreign_keys.length} FK · {t.columns.length} columns
                </span>
              </div>
              {t.tenant_columns.length > 0 && <div className="dbc-muted">Organization column candidates: {t.tenant_columns.map((c) => `${c.column} (${c.confidence})`).join(', ')}</div>}
              {t.sensitive_columns.length > 0 && <div className="dbc-muted">Excluded automatically as sensitive: {t.sensitive_columns.join(', ')}</div>}
              {issue && <div className="dbc-muted" style={{ color: 'var(--status-crit)' }} role="status">{issue}</div>}
              {on && (
                <details>
                  <summary>Configure {t.name}</summary>
                  <div className="dbc-form" style={{ marginTop: 8 }}>
                    <Field label="Data domain"><select value={tm.domain} onChange={(e) => editTable(t.name, (x) => ({ ...x, domain: e.target.value as Domain }))}>{DOMAINS.map((d) => <option key={d}>{d}</option>)}</select></Field>
                    <Field label="Change-tracking column (optional)" hint="Used for incremental sync. Without it the table is fully refreshed.">
                      <select value={tm.watermark_column ?? ''} onChange={(e) => editTable(t.name, (x) => ({ ...x, watermark_column: e.target.value || null }))}>
                        <option value="">None (full refresh)</option>
                        {t.columns.filter((c) => ['datetime', 'date', 'integer'].includes(c.category)).map((c) => <option key={c.name}>{c.name}</option>)}
                      </select>
                    </Field>
                    {!t.primary_key.length && (
                      <fieldset className="wide"><legend>Key columns (this table has no primary key)</legend>
                        {t.columns.map((c) => <label key={c.name} className="dbc-check"><input type="checkbox" checked={tm.key_columns.includes(c.name)} onChange={() => editTable(t.name, (x) => ({ ...x, key_columns: toggle(x.key_columns, c.name) }))} />{c.name}</label>)}
                      </fieldset>
                    )}
                    <fieldset className="wide"><legend>Columns to import</legend>
                      <div className="dbc-actions">
                        {t.columns.map((c) => (
                          <label key={c.name} className="dbc-check" title={sensitive.has(c.name) ? 'Sensitive — never imported' : c.type}>
                            <input type="checkbox" disabled={sensitive.has(c.name)} checked={!sensitive.has(c.name) && tm.columns.includes(c.name)} onChange={() => editTable(t.name, (x) => ({ ...x, columns: toggle(x.columns, c.name) }))} />{c.name}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <details className="wide"><summary>Field bindings{SUBJECT_MEASURE_DOMAINS.includes(tm.domain) ? ' (subject and measure required)' : ' (optional)'}</summary>
                      <div className="dbc-form" style={{ marginTop: 8 }}>
                        {FIELD_KEYS.map((f) => (
                          <Field key={f} label={f[0].toUpperCase() + f.slice(1)}>
                            <select value={tm.fields[f] ?? ''} onChange={(e) => editTable(t.name, (x) => { const fields = { ...x.fields }; if (e.target.value) fields[f as FieldKey] = e.target.value; else delete fields[f as FieldKey]; return { ...x, fields }; })}>
                              <option value="">Not bound</option>{t.columns.filter((c) => !sensitive.has(c.name)).map((c) => <option key={c.name}>{c.name}</option>)}
                            </select>
                          </Field>
                        ))}
                      </div>
                    </details>
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Step 5: every enabled table needs exactly one explicit scope. Nothing defaults to unfiltered. */
export function ScopeStep({ ctx }: { ctx: WizardCtx }) {
  const editTable = useTableEdit(ctx);
  const { mapping, schema } = ctx;
  const entries = enabledTables(mapping);
  const orgValue = mapping.source_organization?.value ?? '';
  const setScope = (name: string, scope: TableScope | undefined) => editTable(name, (t) => ({ ...t, scope }));

  const chooseType = (name: string, type: string) => {
    const st = schema.tables.find((t) => t.name === name);
    if (type === '') return setScope(name, undefined);
    if (type === 'column') return setScope(name, { type: 'column', column: st?.tenant_columns[0]?.column ?? '' });
    if (type === 'parent') return setScope(name, { type: 'parent' });
    if (type === 'reference') return setScope(name, { type: 'reference', approved: false, note: '' });
    return setScope(name, { type: 'single_tenant' });
  };

  if (!entries.length) return <Notice tone="warn">No tables are selected. Go back to step 4.</Notice>;
  return (
    <div className="dbc">
      <Notice tone="info">Choose how each table is limited to this organization{orgValue ? <> (identifier <strong>{orgValue}</strong>)</> : null}. A table without a scope cannot be imported.</Notice>
      {mapping.mode === 'single_tenant' && mapping.single_tenant_confirmed && entries.some(([, t]) => !t.scope) && (
        <div><button type="button" className="dbc-btn" onClick={() => ctx.edit((m) => ({ ...m, tables: Object.fromEntries(Object.entries(m.tables).map(([n, t]) => [n, t.enabled && !t.scope ? { ...t, scope: { type: 'single_tenant' as const } } : t])) }))}>Mark all unscoped tables as single-tenant</button></div>
      )}
      <div className="dbc-list">
        {entries.map(([name, t]) => {
          const st = schema.tables.find((x) => x.name === name);
          const issue = scopeIssue(name, t, mapping, schema.tables);
          const s = t.scope;
          const rels = relationshipsFor(name, schema.tables, mapping.relationships);
          const different = !!s?.value && s.value !== orgValue;
          const typeOptions = [['column', 'Filter by a column'], ['parent', 'Filter through a parent table'], ['reference', 'Reference table (not filtered)'], ...(mapping.mode === 'single_tenant' ? [['single_tenant', 'Single-tenant (whole table)']] : [])];
          return (
            <div key={name} className="dbc-row" data-bad={!!issue}>
              <div className="dbc-row-head"><strong>{name}</strong><span role="status" style={{ color: issue ? 'var(--status-crit)' : 'var(--status-good)', fontWeight: 700, fontSize: 12 }}>{issue ?? 'Scoped'}</span></div>
              <Field label="Scope">
                <select value={s?.type ?? ''} onChange={(e) => chooseType(name, e.target.value)}>
                  <option value="">Choose a scope…</option>{typeOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </Field>
              {s?.type === 'column' && (
                <div className="dbc-form">
                  <Field label="Organization column" hint={st?.tenant_columns.length ? `Suggested: ${st.tenant_columns.map((c) => `${c.column} (${c.confidence})`).join(', ')}` : undefined}>
                    <select value={s.column ?? ''} onChange={(e) => setScope(name, { ...s, column: e.target.value })}>
                      <option value="">Select…</option>{st?.columns.map((c) => <option key={c.name}>{c.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Value matched" hint="Defaults to the selected organization's identifier.">
                    <input type="text" value={s.value ?? orgValue} readOnly={!different && s.value === undefined} onChange={(e) => setScope(name, { ...s, value: e.target.value, value_confirmed: false })} />
                  </Field>
                  {s.value === undefined ? (
                    <div className="wide"><button type="button" className="dbc-btn" onClick={() => setScope(name, { ...s, value: '' })}>Use a different identifier for this table</button></div>
                  ) : (
                    <>
                      {different && (
                        <label className="dbc-check wide"><input type="checkbox" checked={!!s.value_confirmed} onChange={(e) => setScope(name, { ...s, value_confirmed: e.target.checked })} /><span>I confirm this table uses a different identifier for the same organization.</span></label>
                      )}
                      <div className="wide"><button type="button" className="dbc-btn" onClick={() => setScope(name, { type: 'column', column: s.column })}>Use the organization identifier</button></div>
                    </>
                  )}
                </div>
              )}
              {s?.type === 'parent' && (
                rels.length === 0 ? <Notice tone="warn">No relationship from {name} to another table is known. Define and confirm one in step 6, then return here.</Notice> : (
                  <Field label="Reach the organization through" hint="The parent table must also be selected and scoped by a column.">
                    <select value={rels.find((r) => r.parent_table === s.parent_table && r.child_columns.join() === (s.child_columns ?? []).join() && r.parent_columns.join() === (s.parent_columns ?? []).join())?.key ?? ''}
                      onChange={(e) => { const r = rels.find((x) => x.key === e.target.value); setScope(name, r ? { type: 'parent', parent_table: r.parent_table, child_columns: r.child_columns, parent_columns: r.parent_columns } : { type: 'parent' }); }}>
                      <option value="">Select a relationship…</option>{rels.map((r) => <option key={r.key} value={r.key}>{r.label} ({r.source})</option>)}
                    </select>
                  </Field>
                )
              )}
              {s?.type === 'reference' && (
                <div className="dbc-form">
                  <Notice tone="warn"><strong>This table is NOT filtered by organization.</strong> Every row will be imported, including rows that belong to other organizations.</Notice>
                  <label className="dbc-check wide"><input type="checkbox" checked={!!s.approved} onChange={(e) => setScope(name, { ...s, approved: e.target.checked })} /><span>I approve importing all rows of {name} as shared reference data.</span></label>
                  <div className="wide"><Field label="Note (why this is safe)"><input type="text" value={s.note ?? ''} onChange={(e) => setScope(name, { ...s, note: e.target.value })} /></Field></div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Step 6: relationships found from foreign keys, plus ones the user defines and confirms. */
export function RelationshipStep({ ctx }: { ctx: WizardCtx }) {
  const { schema, mapping, edit } = ctx;
  const [draft, setDraft] = useState<UserRelationship>({ child_table: '', child_columns: [], parent_table: '', parent_columns: [], confirmed: false });
  const fks = schema.tables.flatMap((t) => t.foreign_keys.map((fk) => ({ t: t.name, fk }))).filter(({ t }) => mapping.tables[t]?.enabled);
  const child = schema.tables.find((t) => t.name === draft.child_table);
  const parent = schema.tables.find((t) => t.name === draft.parent_table);
  const multi = (e: React.ChangeEvent<HTMLSelectElement>) => Array.from(e.target.selectedOptions).map((o) => o.value);
  const valid = draft.child_table && draft.parent_table && draft.child_columns.length > 0 && draft.child_columns.length === draft.parent_columns.length && draft.confirmed;

  return (
    <div className="dbc">
      <h4>Foreign keys found in the database</h4>
      {fks.length === 0 ? <p className="dbc-muted">None among the selected tables.</p> : (
        <div className="dbc-table-wrap"><table><thead><tr><th>Table</th><th>Columns</th><th>References</th></tr></thead>
          <tbody>{fks.map(({ t, fk }) => <tr key={`${t}.${fk.name}`}><td>{t}</td><td>{fk.columns.join(', ')}</td><td>{fk.ref_table}.{fk.ref_columns.join(', ')}</td></tr>)}</tbody></table></div>
      )}
      <h4>Relationships you defined</h4>
      {mapping.relationships.map((r, i) => (
        <div key={i} className="dbc-row"><div className="dbc-row-head"><span>{r.child_table}.{r.child_columns.join(', ')} → {r.parent_table}.{r.parent_columns.join(', ')}</span>
          <button type="button" className="dbc-btn" onClick={() => edit((m) => ({ ...m, relationships: m.relationships.filter((_, j) => j !== i) }))}>Remove</button></div></div>
      ))}
      <div className="dbc-card">
        <h4>Define a relationship</h4>
        <p className="dbc-muted">Use this when the database has no foreign key. Hold Ctrl or Cmd to select several columns, in matching order.</p>
        <div className="dbc-form">
          <Field label="Child table"><select value={draft.child_table} onChange={(e) => setDraft({ ...draft, child_table: e.target.value, child_columns: [] })}><option value="">Select…</option>{schema.tables.map((t) => <option key={t.name}>{t.name}</option>)}</select></Field>
          <Field label="Parent table"><select value={draft.parent_table} onChange={(e) => setDraft({ ...draft, parent_table: e.target.value, parent_columns: [] })}><option value="">Select…</option>{schema.tables.map((t) => <option key={t.name}>{t.name}</option>)}</select></Field>
          <Field label="Child columns"><select multiple value={draft.child_columns} onChange={(e) => setDraft({ ...draft, child_columns: multi(e) })}>{child?.columns.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
          <Field label="Parent columns"><select multiple value={draft.parent_columns} onChange={(e) => setDraft({ ...draft, parent_columns: multi(e) })}>{parent?.columns.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
          <label className="dbc-check wide"><input type="checkbox" checked={draft.confirmed} onChange={(e) => setDraft({ ...draft, confirmed: e.target.checked })} /><span>I confirm this relationship</span></label>
          <div className="dbc-actions"><button type="button" className="dbc-btn" disabled={!valid} onClick={() => { edit((m) => ({ ...m, relationships: [...m.relationships, draft] })); setDraft({ child_table: '', child_columns: [], parent_table: '', parent_columns: [], confirmed: false }); }}>Add relationship</button></div>
        </div>
      </div>
    </div>
  );
}
