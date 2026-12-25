import { useCallback, useEffect, useState } from 'react';
import { Check, PlayCircle, RotateCcw, Send, X } from 'lucide-react';
import {
  Alert, Button, Card, CardBody, EmptyState, ErrorState, StatusBadge,
} from '../../ui';
import {
  graphHealthApi,
  type GraphHealthDashboard, type GraphHealthProposal, type GraphHealthRecommendation,
} from '../../api/graphHealth';

/**
 * The dashboard + governance queue — see graphHealth.ts for the confirmed
 * endpoints, and its docblock for the confirmed production gap: a proposal
 * created here is real for exactly the request that created it, because
 * `GraphChangeGovernanceService`'s DB-backed repository is never bound in
 * hpbrain_backend's service container. Approve/reject/apply/rollback are
 * wired to the real routes anyway, and the server's own error — "Proposal
 * ... not found" — is what this screen shows when that gap is hit, rather
 * than the screen inventing a friendlier lie.
 */

const DIMENSION_LABEL: Record<string, string> = {
  completeness: 'Completeness',
  accuracy: 'Accuracy',
  connectivity: 'Connectivity',
  freshness: 'Freshness',
  evidence_availability: 'Evidence availability',
};

const GRADE_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  A: 'success', B: 'success', C: 'warning', D: 'danger', F: 'danger', 'N/A': 'neutral',
};

const ISSUE_SECTIONS: { key: keyof GraphHealthDashboard['issues']; label: string }[] = [
  { key: 'orphan_nodes', label: 'Orphan nodes' },
  { key: 'duplicate_entities', label: 'Duplicate entities' },
  { key: 'missing_relationships', label: 'Missing relationships' },
  { key: 'outdated_knowledge', label: 'Outdated knowledge' },
];

function DimensionBar({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
      <span style={{ width: 150, color: '#475569' }}>{label}</span>
      <div style={{ flex: 1, height: 8, borderRadius: 999, background: '#f1f5f9', overflow: 'hidden' }}>
        <div style={{ width: `${Math.max(0, Math.min(100, value))}%`, height: '100%', background: value >= 70 ? '#16a34a' : value >= 40 ? '#d97706' : '#dc2626' }} />
      </div>
      <span style={{ width: 44, textAlign: 'right', fontWeight: 600 }}>{value.toFixed(0)}%</span>
    </div>
  );
}

interface ProposalState {
  proposal: GraphHealthProposal | null;
  busy: string | null;
  error: string | null;
}

export default function GraphHealthPanel({ tenantId }: { tenantId: string }) {
  const [dashboard, setDashboard] = useState<GraphHealthDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [proposals, setProposals] = useState<Record<string, ProposalState>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDashboard(await graphHealthApi.dashboard(tenantId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The graph health dashboard could not be loaded.');
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { void load(); }, [load]);

  const DEFAULT_PROPOSAL_STATE: ProposalState = { proposal: null, busy: null, error: null };

  const update = (id: string, patch: Partial<ProposalState>) => {
    setProposals((prev) => {
      const current = prev[id] ?? DEFAULT_PROPOSAL_STATE;
      return { ...prev, [id]: { ...current, ...patch } };
    });
  };

  const propose = async (rec: GraphHealthRecommendation) => {
    update(rec.id, { busy: 'proposing', error: null });
    try {
      const proposal = await graphHealthApi.propose(rec);
      update(rec.id, { proposal, busy: null });
    } catch (cause) {
      update(rec.id, { busy: null, error: cause instanceof Error ? cause.message : 'The proposal was refused by the server.' });
    }
  };

  const act = async (rec: GraphHealthRecommendation, action: 'approve' | 'reject' | 'apply' | 'rollback') => {
    const current = proposals[rec.id]?.proposal;
    if (!current) return;
    update(rec.id, { busy: action, error: null });
    try {
      const proposal = action === 'apply'
        ? (await graphHealthApi.apply(current.proposal_id)).proposal
        : action === 'rollback'
          ? (await graphHealthApi.rollback(current.proposal_id)).proposal
          : action === 'approve'
            ? await graphHealthApi.approve(current.proposal_id)
            : await graphHealthApi.reject(current.proposal_id);
      update(rec.id, { proposal, busy: null });
    } catch (cause) {
      update(rec.id, { busy: null, error: cause instanceof Error ? cause.message : `The ${action} was refused by the server.` });
    }
  };

  if (loading) {
    return <p style={{ fontSize: 13, color: '#64748b' }}>Scanning the graph…</p>;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => void load()} />;
  }

  if (!dashboard) {
    return null;
  }

  const quality = dashboard.overall.quality;
  const scanned = quality.scan_status === 'complete';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Card>
        <CardBody>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <StatusBadge tone={GRADE_TONE[quality.grade] ?? 'neutral'} icon={false}>
                Grade {quality.grade}
              </StatusBadge>
              <span style={{ fontSize: 22, fontWeight: 700 }}>
                {quality.overall_score === null ? '—' : quality.overall_score.toFixed(1)}
              </span>
              <span style={{ fontSize: 12, color: '#64748b' }}>/ 100</span>
            </div>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              {dashboard.pagination && `${quality.total_scanned_nodes} nodes, ${quality.total_scanned_relationships} relationships scanned`}
              {' · '}source: {quality.data_source}
              {' · '}scan: {quality.scan_status}
              {dashboard.neo4j_available === false && ' · Neo4j not reachable'}
            </div>
          </div>

          {!scanned && (
            <div style={{ marginTop: 12 }}>
              <Alert tone="info" title="No scoreable graph data for this tenant">
                {quality.scan_status === 'unavailable'
                  ? 'The graph reader is unavailable, so nothing was scanned. The grade above is not a real measurement.'
                  : 'This tenant\'s graph projection currently has no nodes to scan, so there is nothing to score yet.'}
              </Alert>
            </div>
          )}

          {scanned && (
            <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(Object.keys(quality.dimensions) as (keyof typeof quality.dimensions)[]).map((key) => (
                <DimensionBar key={key} label={DIMENSION_LABEL[key] ?? key} value={quality.dimensions[key]} />
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {scanned && (
        <Card>
          <CardBody>
            <h3 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 600 }}>
              Detected issues ({dashboard.issues.summary.total_issues})
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {ISSUE_SECTIONS.map(({ key, label }) => {
                const items = dashboard.issues[key] as unknown as Array<{ reason: string }>;
                return (
                  <div key={key}>
                    <p style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 600 }}>{label} ({items.length})</p>
                    {items.length === 0 ? (
                      <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>None found.</p>
                    ) : (
                      <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, color: '#64748b' }}>
                        {items.slice(0, 5).map((item, i) => <li key={i}>{item.reason}</li>)}
                        {items.length > 5 && <li>+{items.length - 5} more</li>}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardBody>
          <h3 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>
            Suggested fixes ({dashboard.recommendations.length})
          </h3>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: '#64748b' }}>
            Proposing a fix creates a real, tenant-scoped approval record. Proposals created in this session are
            tracked below only — there is currently no endpoint to list previously created proposals.
          </p>

          {dashboard.recommendations.length === 0 ? (
            <EmptyState title="No fixes to suggest" description="The scan found nothing that needs a correction right now." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {dashboard.recommendations.map((rec) => {
                const state = proposals[rec.id];
                const proposal = state?.proposal ?? null;
                const busy = state?.busy ?? null;

                return (
                  <div key={rec.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>{rec.title}</strong>
                      <StatusBadge tone={rec.priority === 'high' ? 'danger' : rec.priority === 'medium' ? 'warning' : 'neutral'} icon={false}>
                        {rec.priority} priority
                      </StatusBadge>
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>{rec.rationale}</p>
                    <p style={{ margin: '2px 0 0', fontSize: 11, color: '#94a3b8' }}>
                      {rec.category.replace(/_/g, ' ')} · {Math.round(rec.confidence * 100)}% confidence · target(s): {rec.target_ids.join(', ')}
                    </p>

                    {state?.error && <div style={{ marginTop: 8 }}><Alert tone="danger">{state.error}</Alert></div>}

                    {proposal && (
                      <p style={{ margin: '8px 0 0', fontSize: 11, color: '#475569' }}>
                        Proposal <code>{proposal.proposal_id}</code> — <strong>{proposal.status.replace(/_/g, ' ')}</strong>
                        {proposal.reviewed_by && <> · reviewed by {proposal.reviewed_by}{proposal.reviewed_at ? ` on ${new Date(proposal.reviewed_at).toLocaleString()}` : ''}</>}
                        {proposal.applied_at && <> · applied {new Date(proposal.applied_at).toLocaleString()}</>}
                      </p>
                    )}

                    <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {!proposal && (
                        <Button size="sm" icon={<Send size={13} />} loading={busy === 'proposing'} onClick={() => void propose(rec)}>
                          Propose fix
                        </Button>
                      )}
                      {proposal?.status === 'pending_approval' && (
                        <>
                          <Button size="sm" variant="primary" icon={<Check size={13} />} loading={busy === 'approve'} onClick={() => void act(rec, 'approve')}>
                            Approve
                          </Button>
                          <Button size="sm" variant="danger" icon={<X size={13} />} loading={busy === 'reject'} onClick={() => void act(rec, 'reject')}>
                            Reject
                          </Button>
                        </>
                      )}
                      {proposal?.status === 'approved' && (
                        <Button size="sm" variant="primary" icon={<PlayCircle size={13} />} loading={busy === 'apply'} onClick={() => void act(rec, 'apply')}>
                          Apply
                        </Button>
                      )}
                      {proposal?.status === 'applied' && (
                        <Button size="sm" variant="secondary" icon={<RotateCcw size={13} />} loading={busy === 'rollback'} onClick={() => void act(rec, 'rollback')}>
                          Roll back
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
