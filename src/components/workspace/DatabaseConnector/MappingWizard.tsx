import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react';
import { dbConnectorApi } from '../../../api/dbConnector';
import type { DbConnection, Mapping, PreviewResponse, RelatedCount, SchemaResponse, Validation } from '../../../api/dbConnector';
import { useToast } from '../../Toast';
import { ErrorBanner, Notice, Pill } from './parts';
import { OrgDiscoveryStep, OrgSelectionStep } from './StepsOrg';
import { RelationshipStep, ScopeStep, TableSelectionStep } from './StepsTables';
import { PreviewStep, ValidationStep } from './StepsReview';
import { cleanMapping, emptyMapping, enabledTables, errorInfo, formatDate, scopeIssue, tableKeyIssue, type ErrorInfo } from './helpers';
import type { WizardCtx } from './wizardTypes';

const STEPS = ['Connection setup', 'Find organization', 'Confirm organization', 'Select tables', 'Organization filters', 'Relationships', 'Data preview', 'Validation', 'Final confirmation'];
type State = 'ok' | 'bad' | 'todo';

interface Props {
  connection: DbConnection;
  organization: { id: string; name: string } | null;
  startStep: number;
  onClose: () => void;
  onConnectionChange: (c: DbConnection) => void;
  onSynced: (c: DbConnection) => void;
}

export default function MappingWizard({ connection, organization, startStep, onClose, onConnectionChange, onSynced }: Props) {
  const { showToast } = useToast();
  const [step, setStep] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [schema, setSchema] = useState<SchemaResponse | null>(null);
  const [schemaChanged, setSchemaChanged] = useState(false);
  const [mapping, setMapping] = useState<Mapping>(emptyMapping());
  const [unsaved, setUnsaved] = useState(false);
  const [mappingHash, setMappingHash] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewFresh, setPreviewFresh] = useState(false);
  const [validation, setValidation] = useState<Validation | null>(null);
  const [orgName, setOrgName] = useState('');
  const [orgConfirmed, setOrgConfirmed] = useState(false);
  const [related, setRelated] = useState<RelatedCount[] | null>(null);
  const [finalConfirm, setFinalConfirm] = useState(false);
  const [approvedLocal, setApprovedLocal] = useState(false);
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const stepRef = useRef<HTMLHeadingElement>(null);

  const run = useCallback(async <T,>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(key); setError(null);
    try { return await fn(); } catch (e) { setError(errorInfo(e)); return undefined; } finally { setBusy(null); }
  }, []);

  // Initial load: existing schema + saved mapping.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [s, m] = await Promise.allSettled([dbConnectorApi.schema(connection.id), dbConnectorApi.getMapping(connection.id)]);
      if (cancelled) return;
      if (s.status === 'fulfilled') setSchema(s.value);
      else if (errorInfo(s.reason).code !== 'schema_not_discovered') setError(errorInfo(s.reason));
      if (m.status === 'fulfilled') {
        setMappingHash(m.value.mapping_hash);
        if (m.value.mapping) {
          const loadedMapping = cleanMapping({ ...emptyMapping(), ...m.value.mapping });
          setMapping(loadedMapping);
          setOrgConfirmed(!!loadedMapping.source_organization?.value || loadedMapping.mode === 'single_tenant');
          if (connection.source_organization) setOrgName(connection.source_organization.name);
        }
      }
      setStep(s.status === 'fulfilled' && m.status === 'fulfilled' && m.value.mapping ? startStep : 0);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [connection.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const edit = useCallback((fn: (m: Mapping) => Mapping) => {
    setMapping((m) => fn(m)); setUnsaved(true); setPreviewFresh(false); setFinalConfirm(false); setApprovedLocal(false); setEdited(true);
  }, []);

  const persist = useCallback(async (): Promise<boolean> => {
    if (!unsaved) return true;
    const r = await run('save', () => dbConnectorApi.saveMapping(connection.id, cleanMapping(mapping)));
    if (!r) return false;
    setMappingHash(r.mapping_hash); setValidation(r.validation); setUnsaved(false);
    return true;
  }, [unsaved, mapping, connection.id, run]);

  const runPreview = useCallback(async () => {
    if (!(await persist())) return;
    const p = await run('preview', () => dbConnectorApi.preview(connection.id));
    if (!p) return;
    setPreview(p); setMappingHash(p.mapping_hash); setValidation(p.validation); setPreviewFresh(true);
  }, [persist, run, connection.id]);

  const discover = async () => {
    const r = await run('discover', () => dbConnectorApi.discover(connection.id));
    if (r) { setSchema(r); setSchemaChanged(!!r.schema_changed); }
  };
  const testConn = async () => {
    const r = await run('test', () => dbConnectorApi.test(connection.id));
    if (r) setTestMsg({ ok: r.ok, text: r.ok ? `Connection works${r.table_count != null ? ` (${r.table_count} tables)` : ''}.` : (r.message ?? 'The test failed.') });
  };

  const approvedView = approvedLocal || (connection.mapping_status === 'approved' && !edited && !unsaved);

  // Per-step validity.
  const states = useMemo<State[]>(() => {
    const so = mapping.source_organization;
    const single = mapping.mode === 'single_tenant';
    const en = enabledTables(mapping);
    const tables = schema?.tables ?? [];
    const s: State[] = [];
    s[0] = schema ? 'ok' : 'todo';
    s[1] = single || (so?.table && so.pk_column && so.name_column) ? 'ok' : 'todo';
    s[2] = single ? (mapping.single_tenant_confirmed ? 'ok' : 'todo') : so?.value && orgConfirmed ? 'ok' : 'todo';
    s[3] = en.length === 0 ? 'todo' : en.some(([n, t]) => tableKeyIssue(t, tables.find((x) => x.name === n))) ? 'bad' : 'ok';
    s[4] = en.length === 0 ? 'todo' : en.some(([n, t]) => scopeIssue(n, t, mapping, tables)) ? 'bad' : 'ok';
    s[5] = mapping.relationships.some((r) => !r.confirmed) ? 'bad' : 'ok';
    s[6] = preview && previewFresh ? 'ok' : 'todo';
    s[7] = !preview || !previewFresh ? 'todo' : preview.validation.valid && preview.errors.length === 0 && preview.tables.every((t) => t.errors.length === 0) ? 'ok' : 'bad';
    s[8] = approvedView ? 'ok' : 'todo';
    return s;
  }, [mapping, schema, orgConfirmed, preview, previewFresh, approvedView]);

  const reachable = (i: number) => states.slice(0, i).every((x, j) => x === 'ok' || (j === 5 && x !== 'bad'));
  const go = async (i: number) => {
    if (i === step || !reachable(i)) return;
    if (i > step && step >= 1 && step <= 5 && !(await persist())) return;
    setStep(i); setError(null);
  };

  useEffect(() => { stepRef.current?.focus(); }, [step]);
  useEffect(() => { if (loaded && step === 6 && !previewFresh && schema && !busy) void runPreview(); }, [step, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const approve = async () => {
    if (!preview) return;
    const r = await run('approve', () => dbConnectorApi.approve(connection.id, preview.mapping_hash));
    if (r) { onConnectionChange(r.connection); showToast('success', 'Mapping approved.'); setApprovedLocal(true); }
  };
  const syncNow = async () => {
    const r = await run('sync', () => dbConnectorApi.sync(connection.id));
    if (r) { showToast('info', 'Sync started.'); onSynced(connection); }
  };

  const ctx: WizardCtx | null = schema ? { connection, schema, mapping, edit, orgName, setOrgName, orgConfirmed, setOrgConfirmed, related, setRelated, preview, previewFresh } : null;
  const canNext = states[step] === 'ok' || (step === 5 && states[5] !== 'bad');
  const approvable = !!preview && previewFresh && !unsaved && preview.approvable && preview.mapping_hash === mappingHash && finalConfirm;
  const so = mapping.source_organization;

  return (
    <div className="dbc">
      <div className="dbc-head">
        <div><h2>Configure mapping — {connection.name}</h2><p>Nine short steps. Nothing is imported until you approve at the end.</p></div>
        <button className="dbc-btn" onClick={onClose}><ArrowLeft size={14} />Back to connections</button>
      </div>
      <div className="dbc-rail" aria-hidden><i style={{ width: `${(step / (STEPS.length - 1)) * 100}%` }} /></div>
      <ol className="dbc-steps" aria-label="Mapping steps">
        {STEPS.map((label, i) => (
          <li key={label} className="dbc-step" data-done={i < step ? 'true' : undefined} data-state={states[i] === 'ok' ? 'ok' : states[i] === 'bad' ? 'bad' : undefined}>
            <button type="button" aria-current={i === step ? 'step' : undefined} disabled={!loaded || !reachable(i)} onClick={() => void go(i)}>
              <strong>{i + 1}. {label}</strong><small>{states[i] === 'ok' ? 'Valid' : states[i] === 'bad' ? 'Needs attention' : i === step ? 'In progress' : 'Not done'}</small>
            </button>
          </li>
        ))}
      </ol>
      <section className="dbc-card" aria-live="polite" aria-busy={!!busy}>
        <h3 tabIndex={-1} ref={stepRef}>{step + 1}. {STEPS[step]}</h3>
        <ErrorBanner error={error} />
        {!loaded && <p className="dbc-muted">Loading…</p>}
        {loaded && step === 0 && (
          <>
            <dl className="dbc-facts">
              <div><dt>Connection</dt><dd>{connection.driver} · {connection.host_label}</dd></div>
              <div><dt>Status</dt><dd><Pill value={connection.status} /></dd></div>
              <div><dt>Brain organization</dt><dd>{organization ? `${organization.name} (${organization.id})` : '—'}</dd></div>
              <div><dt>Schema discovered</dt><dd>{schema ? `${schema.table_count} tables · ${formatDate(connection.schema_discovered_at)}` : 'Not yet'}</dd></div>
            </dl>
            {schemaChanged && <Notice tone="warn">The source schema changed since it was last discovered. Review your table selections and filters, then approve the mapping again.</Notice>}
            {testMsg && <Notice tone={testMsg.ok ? 'good' : 'crit'}>{testMsg.text}</Notice>}
            <div className="dbc-actions">
              <button className="dbc-btn" onClick={() => void testConn()} disabled={!!busy}>{busy === 'test' ? 'Testing…' : 'Test Connection'}</button>
              <button className="dbc-btn" data-variant="primary" onClick={() => void discover()} disabled={!!busy}><RefreshCw size={14} />{busy === 'discover' ? 'Reading schema…' : schema ? 'Refresh Schema' : 'Discover Schema'}</button>
            </div>
          </>
        )}
        {loaded && step > 0 && !ctx && <Notice tone="warn">Discover the schema in step 1 first.</Notice>}
        {ctx && step === 1 && <OrgDiscoveryStep ctx={ctx} />}
        {ctx && step === 2 && <OrgSelectionStep ctx={ctx} />}
        {ctx && step === 3 && <TableSelectionStep ctx={ctx} />}
        {ctx && step === 4 && <ScopeStep ctx={ctx} />}
        {ctx && step === 5 && <RelationshipStep ctx={ctx} />}
        {ctx && step === 6 && <PreviewStep preview={preview} fresh={previewFresh} busy={busy === 'preview' || busy === 'save'} />}
        {ctx && step === 7 && <ValidationStep validation={preview?.validation ?? validation} fresh={previewFresh} />}
        {ctx && step === 8 && (
          <div className="dbc">
            <dl className="dbc-facts">
              <div><dt>Organization</dt><dd>{mapping.mode === 'single_tenant' ? 'Single-tenant database' : <>{orgName || connection.source_organization?.name} <span className="dbc-mono">{so?.table}.{so?.pk_column} = {so?.value}</span></>}</dd></div>
              <div><dt>Brain organization</dt><dd>{organization?.name ?? '—'}</dd></div>
            </dl>
            <div className="dbc-table-wrap"><table><thead><tr><th>Table</th><th>Domain</th><th>Filter</th><th>Rows</th></tr></thead>
              <tbody>{(preview?.tables ?? []).map((t) => <tr key={t.table}><td>{t.table}</td><td>{t.domain}</td><td className="dbc-mono">{t.filter}</td><td>{t.count ?? '?'}</td></tr>)}</tbody></table></div>
            {!previewFresh && <Notice tone="warn">The mapping changed after the last preview. Go back to step 7 and preview again before approving.</Notice>}
            {approvedView ? (
              <>
                <Notice tone="good"><CheckCircle2 size={14} aria-hidden /> Mapping approved{connection.approved_at ? ` ${formatDate(connection.approved_at)}` : ''}.</Notice>
                <div className="dbc-actions"><button className="dbc-btn" data-variant="primary" onClick={() => void syncNow()} disabled={!!busy}>{busy === 'sync' ? 'Starting…' : 'Sync Now'}</button><button className="dbc-btn" onClick={onClose}>Done</button></div>
              </>
            ) : (
              <>
                <label className="dbc-check"><input type="checkbox" checked={finalConfirm} onChange={(e) => setFinalConfirm(e.target.checked)} disabled={!previewFresh} /><span>I confirm this mapping is correct and only this organization&apos;s data will be imported.</span></label>
                <div className="dbc-actions"><button className="dbc-btn" data-variant="primary" disabled={!approvable || !!busy} onClick={() => void approve()}>{busy === 'approve' ? 'Approving…' : 'Approve mapping'}</button></div>
              </>
            )}
          </div>
        )}
      </section>
      <div className="dbc-actions end">
        {busy === 'save' && <span className="dbc-muted" role="status">Saving mapping…</span>}
        {step === 6 && <button className="dbc-btn" onClick={() => void runPreview()} disabled={!!busy}><RefreshCw size={14} />Preview again</button>}
        <button className="dbc-btn" onClick={() => void go(step - 1)} disabled={step === 0 || !!busy}><ArrowLeft size={14} />Back</button>
        {step < 8 && <button className="dbc-btn" data-variant="primary" onClick={() => void go(step + 1)} disabled={!canNext || !!busy}>Next<ArrowRight size={14} /></button>}
      </div>
    </div>
  );
}
