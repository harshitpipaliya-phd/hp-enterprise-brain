import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronDown, CircleDashed, Clock3, HelpCircle, MinusCircle,
  RefreshCw, ShieldCheck, XCircle,
} from 'lucide-react';
import { coverageApi } from '../../api/coverage';
import type {
  CoveragePipeline, CoverageReport, PipelineEvidence, PipelineStage, PipelineStatus,
} from '../../api/coverage';
import { Button, ErrorState, HeaderActions, PageHeader, Skeleton } from '../../ui';
import './CoverageOverview.css';

interface Props {
  tenantId: string;
  organizationName?: string;
}

const STATUS: Record<PipelineStatus, { label: string; icon: React.ReactNode }> = {
  ok: { label: 'Healthy', icon: <CheckCircle2 size={14} aria-hidden="true" /> },
  attention: { label: 'Needs attention', icon: <AlertTriangle size={14} aria-hidden="true" /> },
  broken: { label: 'Broken', icon: <XCircle size={14} aria-hidden="true" /> },
  pending: { label: 'Processing', icon: <Clock3 size={14} aria-hidden="true" /> },
  unverified: { label: 'Unverified', icon: <HelpCircle size={14} aria-hidden="true" /> },
  not_configured: { label: 'Not configured', icon: <CircleDashed size={14} aria-hidden="true" /> },
  not_applicable: { label: 'Not applicable', icon: <MinusCircle size={14} aria-hidden="true" /> },
};

function StatusPill({ status }: { status: PipelineStatus }) {
  const meta = STATUS[status] ?? STATUS.unverified;
  return (
    <span className="cov-pill" data-status={status in STATUS ? status : 'unverified'}>
      {meta.icon}
      {meta.label}
    </span>
  );
}

export function evidenceValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return 'Not available';
  return typeof value === 'number' ? value.toLocaleString() : String(value);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not available';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

function Evidence({ items }: { items: PipelineEvidence[] }) {
  if (items.length === 0) return <p className="cov-muted">No evidence was reported for this stage.</p>;
  return (
    <dl className="cov-evidence">
      {items.map((e, i) => (
        <div key={`${e.label}-${i}`} className="cov-evidence__row">
          <dt>{e.label}</dt>
          <dd>
            {evidenceValue(e.value)}
            {e.note && <span className="cov-muted"> — {e.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

type StageView = Omit<PipelineStage, 'key'> & { key: string };

function StageCard({ stage, step }: { stage: StageView; step: number }) {
  const [open, setOpen] = useState(false);
  const bodyId = `cov-stage-${stage.key}`;
  return (
    <li className="cov-stage" data-status={stage.status}>
      <button
        type="button"
        className="cov-stage__head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="cov-stage__step" aria-hidden="true">{step}</span>
        <span className="cov-stage__title">{stage.label}</span>
        <StatusPill status={stage.status} />
        <p className="cov-stage__summary">{stage.summary}</p>
        <ChevronDown size={16} className="cov-chev" data-open={open} aria-hidden="true" />
      </button>
      {open && (
        <div id={bodyId} className="cov-stage__body">
          <Evidence items={stage.evidence ?? []} />
        </div>
      )}
    </li>
  );
}

function Section({ title, hint, children, defaultOpen = false }: {
  title: string; hint?: string; children: React.ReactNode; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = `cov-sec-${title.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <section className="cov-section">
      <button type="button" className="cov-section__head" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} title={hint}>
        <span>{title}</span>
        <ChevronDown size={16} className="cov-chev" data-open={open} aria-hidden="true" />
      </button>
      {open && <div id={id} className="cov-section__body">{hint && <p className="cov-muted cov-definition">{hint}</p>}{children}</div>}
    </section>
  );
}

function Unsupported({ reason, fallback }: { reason?: string | null; fallback: string }) {
  return <p className="cov-unsupported" role="note">{reason || fallback}</p>;
}

function pct(v: number | null | undefined): string {
  return v === null || v === undefined ? 'Not available' : `${v}%`;
}

function Axis({ label, value, title }: { label: string; value: number | null | undefined; title?: string }) {
  return (
    <div className="cov-axis" title={title}>
      <span className="cov-axis__label">{label}</span>
      <strong>{pct(value)}</strong>
    </div>
  );
}

function Stepper({ report }: { report: CoverageReport }) {
  const pipeline: CoveragePipeline | null | undefined = report.pipeline;
  if (!pipeline || !Array.isArray(pipeline.stages)) {
    return <p className="cov-unsupported" role="note">Pipeline detail not available from this server version.</p>;
  }
  const frontend: StageView = {
    key: 'frontend',
    label: 'Frontend',
    status: 'ok',
    summary: 'This screen received and rendered the response.',
    evidence: [{ label: 'Rendered', value: 'This screen received and rendered the response' }],
  };
  const stages: StageView[] = [...pipeline.stages, frontend];
  return (
    <ol className="cov-stepper" aria-label="Data pipeline stages">
      {stages.map((s, i) => <StageCard key={s.key} stage={s} step={i + 1} />)}
    </ol>
  );
}

function Summary({ pipeline }: { pipeline: CoveragePipeline | null | undefined }) {
  if (!pipeline?.health) return null;
  const h = pipeline.health;
  const chips: Array<[string, number, string]> = [
    ['Broken', h.broken, 'broken'], ['Needs attention', h.attention, 'attention'],
    ['Processing', h.pending, 'pending'], ['Unverified', h.unverified, 'unverified'],
  ];
  return (
    <div className="cov-summary" role="group" aria-label="Pipeline health">
      <p className="cov-summary__main" title={h.basis ?? undefined}>
        <strong>{h.healthy} of {h.countedStages}</strong> stages healthy
      </p>
      <ul className="cov-summary__chips">
        {chips.map(([label, n, tone]) => (
          <li key={label} data-status={tone} data-zero={n === 0}>{label}: <strong>{n}</strong></li>
        ))}
      </ul>
      {h.basis && <p className="cov-muted cov-summary__basis">{h.basis}</p>}
    </div>
  );
}

function Sections({ r }: { r: CoverageReport }) {
  const d = r.definitions ?? {};
  const sd = r.sourceDiscovery;
  const rp = r.recordProcessing;
  const fc = r.fieldCompleteness;
  const dq = r.dataQuality;
  const fr = r.freshness;
  const gs = r.graphSparsity;
  const staleBy = new Map((fr?.configuredSources ?? []).map((s) => [s.sourceKey, s]));

  return (
    <div className="cov-sections">
      <Section title="Sources & mapping" hint={d.sourceDiscovery} defaultOpen>
        {!sd ? <Unsupported fallback="Source discovery was not reported." /> : (
          <>
            <div className="cov-axes"><Axis label="Entities mapped" value={sd.universalEntities?.coveragePct} title={d.sourceDiscovery} /></div>
            <div className="cov-grid">
              <div className="cov-card">
                <h4>Mapped entities ({sd.universalEntities?.mapped ?? 0} of {sd.universalEntities?.total ?? 0})</h4>
                {(sd.universalEntities?.mappedEntities ?? []).length === 0
                  ? <p className="cov-muted">No entity is mapped yet.</p>
                  : <ul className="cov-tags">{sd.universalEntities.mappedEntities.map((e) => <li key={e}>{e}</li>)}</ul>}
              </div>
              <div className="cov-card">
                <h4>Unmapped entities</h4>
                {(sd.universalEntities?.unmappedEntities ?? []).length === 0
                  ? <p className="cov-muted">Every entity is mapped.</p>
                  : <ul className="cov-tags">{sd.universalEntities.unmappedEntities.map((e) => <li key={e}>{e}</li>)}</ul>}
              </div>
            </div>
            <h4 className="cov-sub">Configured sources ({sd.activeSourceCount ?? 0} active of {sd.configuredSourceCount ?? 0})</h4>
            {(sd.configuredSources ?? []).length === 0 ? <p className="cov-muted">No source is configured.</p> : (
              <div className="cov-table-wrap"><table className="cov-table">
                <thead><tr><th>Source</th><th>Type</th><th>Entity</th><th>Active</th><th>Last sync</th></tr></thead>
                <tbody>{sd.configuredSources.map((s, i) => {
                  const stale = staleBy.get(s.sourceKey)?.isStale;
                  return (
                    <tr key={`${s.sourceKey}-${i}`}>
                      <td>{s.displayName || s.sourceKey || 'Not available'}</td>
                      <td>{s.sourceType || 'Not available'}</td>
                      <td>{s.universalEntity || 'Not available'}</td>
                      <td>{s.isActive ? 'Yes' : 'No'}</td>
                      <td>{formatDate(s.lastSyncedAt)} {stale === true && <span className="cov-stale">Stale</span>}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
          </>
        )}
      </Section>

      <Section title="Imports" hint={d.recordProcessing}>
        {!rp?.supported ? <Unsupported reason={rp?.reason} fallback="Import processing is not available." /> : (
          <>
            <div className="cov-axes"><Axis label="Rows processed" value={rp.processingCoveragePct} title={d.recordProcessing} /></div>
            <div className="cov-grid">
              <div className="cov-card"><h4>Rows</h4><dl className="cov-evidence">
                <div className="cov-evidence__row"><dt>Submitted</dt><dd>{evidenceValue(rp.totalRowsSubmitted)}</dd></div>
                <div className="cov-evidence__row"><dt>Processed</dt><dd>{evidenceValue(rp.rowsProcessed)}</dd></div>
                <div className="cov-evidence__row"><dt>Failed</dt><dd>{evidenceValue(rp.rowsFailed)}</dd></div>
                <div className="cov-evidence__row"><dt>Duplicate</dt><dd>{evidenceValue(rp.rowsDuplicate)}</dd></div>
                <div className="cov-evidence__row"><dt>Last successful import</dt><dd>{formatDate(rp.lastSuccessfulImportAt)}</dd></div>
              </dl></div>
              <div className="cov-card"><h4>Jobs by status ({rp.totalJobs ?? 0})</h4>
                {Object.keys(rp.byStatus ?? {}).length === 0 ? <p className="cov-muted">No jobs.</p> : (
                  <table className="cov-table"><thead><tr><th>Status</th><th>Jobs</th></tr></thead>
                    <tbody>{Object.entries(rp.byStatus ?? {}).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
                )}
              </div>
            </div>
            <h4 className="cov-sub">Exclusion samples</h4>
            {(rp.exclusionSamples ?? []).length === 0 ? <p className="cov-muted">No exclusions were recorded.</p>
              : <ul className="cov-list">{rp.exclusionSamples!.map((s, i) => <li key={i}>{s}</li>)}</ul>}
          </>
        )}
      </Section>

      <Section title="Field completeness" hint={d.fieldCompleteness}>
        {!fc?.supported ? <Unsupported reason={fc?.reason} fallback="Field completeness is not available." /> : (
          <>
            <div className="cov-axes"><Axis label="Fields populated" value={fc.overallPct} title={d.fieldCompleteness} /></div>
            {(fc.datasets ?? []).length === 0 ? <p className="cov-muted">No dataset is connected.</p> : (
              <div className="cov-grid">{fc.datasets!.map((ds, i) => (
                <div className="cov-card" key={`${ds.dataset}-${i}`}>
                  <h4>{ds.label || ds.dataset || 'Dataset'}</h4>
                  <p className="cov-muted">{ds.records.toLocaleString()} records · {ds.fieldsPresent} of {ds.fieldsTotal} fields ({pct(ds.completenessPct)})</p>
                  {ds.missingFields.length > 0
                    ? <p>Missing: {ds.missingFields.join(', ')}</p> : <p className="cov-muted">No recognised field is missing.</p>}
                </div>
              ))}</div>
            )}
          </>
        )}
      </Section>

      <Section title="Data quality" hint={d.dataQuality}>
        {!dq?.supported ? <Unsupported reason={dq?.reason} fallback="Data quality is not available." /> : (
          <>
            <div className="cov-axes">
              <Axis label="Clean" value={dq.cleanRatePct} title={d.dataQuality} />
              <Axis label="Errored" value={dq.errorRatePct} title={d.dataQuality} />
              <Axis label="Duplicate" value={dq.duplicateRatePct} title={d.dataQuality} />
            </div>
            {(dq.exclusionSamples ?? []).length === 0 ? <p className="cov-muted">No exclusion samples.</p>
              : <ul className="cov-list">{dq.exclusionSamples!.map((s, i) => <li key={i}>{s}</li>)}</ul>}
          </>
        )}
      </Section>

      <Section title="Freshness" hint={d.freshness}>
        {!fr || (fr.datasets ?? []).length === 0 ? <p className="cov-muted">No dataset has received data yet.</p> : (
          <div className="cov-table-wrap"><table className="cov-table">
            <thead><tr><th>Dataset</th><th>Last ingested</th><th>Days since</th><th>Span (days)</th></tr></thead>
            <tbody>{fr.datasets.map((x, i) => (
              <tr key={`${x.dataset}-${i}`}><td>{x.label || x.dataset}</td><td>{formatDate(x.lastIngestedAt)}</td>
                <td>{evidenceValue(x.daysSinceLastIngest)}</td><td>{evidenceValue(x.spanDays)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </Section>

      <Section title="Graph" hint={d.graphSparsity}>
        {!gs?.supported ? <Unsupported reason={gs?.reason} fallback="Graph coverage is not available." /> : (
          <>
            <div className="cov-axes"><Axis label="Labels populated" value={gs.coveragePct} title={d.graphSparsity} /></div>
            {(gs.labels ?? []).length === 0 ? <p className="cov-muted">No graph labels reported.</p> : (
              <div className="cov-table-wrap"><table className="cov-table">
                <thead><tr><th>Label</th><th>Nodes</th><th>Status</th></tr></thead>
                <tbody>{gs.labels!.map((l) => (
                  <tr key={l.label} title={l.note ?? undefined}><td>{l.label}</td><td>{evidenceValue(l.nodeCount)}</td><td>{l.status.replace(/_/g, ' ')}</td></tr>
                ))}</tbody>
              </table></div>
            )}
          </>
        )}
      </Section>
    </div>
  );
}

export default function CoverageOverview({ tenantId, organizationName }: Props) {
  const [report, setReport] = useState<CoverageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback((fresh: boolean) => {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    coverageApi.get(tenantId, fresh)
      .then((r) => { if (mine === seq.current) setReport(r); })
      .catch(() => { if (mine === seq.current) setError('Failed to load'); })
      .finally(() => { if (mine === seq.current) setLoading(false); });
  }, [tenantId]);

  useEffect(() => { setReport(null); load(false); }, [load]);

  return (
    <div className="cov-page">
      <PageHeader
        variant="intelligence"
        icon={<ShieldCheck />}
        title="Data Coverage"
        description={`How far ${organizationName ?? 'this organization'}'s data has travelled through the Brain, stage by stage. Each axis is reported separately; none is blended into a single score.`}
        meta={report ? [{ label: `Computed at ${formatDate(report.computedAt)}` }] : []}
        actions={(
          <HeaderActions>
            <Button onClick={() => load(true)} loading={loading} icon={<RefreshCw size={15} aria-hidden="true" />}>Refresh</Button>
          </HeaderActions>
        )}
      />

      {error && !report && <ErrorState title="Failed to load" message="The coverage report could not be loaded." onRetry={() => load(false)} />}

      {loading && !report && !error && (
        <div className="cov-skeleton" role="status" aria-label="Loading coverage">
          <Skeleton width="100%" height={72} radius={12} />
          <Skeleton width="100%" height={160} radius={12} />
          <Skeleton width="100%" height={240} radius={12} />
        </div>
      )}

      {report && (
        <>
          {error && <p className="cov-unsupported" role="alert">{error}</p>}
          <Summary pipeline={report.pipeline} />
          <section aria-label="Pipeline" className="cov-pipeline"><Stepper report={report} /></section>
          <Sections r={report} />
        </>
      )}
    </div>
  );
}
