import { useCallback, useEffect, useState } from 'react';
import { Check, RotateCcw, Search, X } from 'lucide-react';
import {
  Alert, Button, Card, CardBody, EmptyState, ErrorState, Field, Select, StatusBadge,
} from '../../ui';
import {
  relationshipAnalyticsApi, relationshipRecommendationApi,
  type CentralityNode, type Discovery, type DiscoverMode, type RelationshipRecommendation,
} from '../../api/relationshipDiscovery';

/**
 * Known graph node labels this tenant's projection can hold — copied from
 * `App\Domain\Graph\GraphVocabulary::LABEL_FAMILY` (hpbrain_backend), the one
 * list the server itself validates `label` against (`discover`/`centrality`
 * 422 with "Unknown graph label" otherwise). Kept as a plain list rather than
 * a live lookup: there is no HTTP route that exposes this vocabulary, and the
 * set changes rarely enough that duplicating it here beats adding one.
 */
const KNOWN_LABELS = [
  'Organization', 'Department', 'Person', 'Student', 'Standard', 'Subject', 'Dataset',
  'Concept', 'JobRole', 'Competency', 'Signal', 'Evidence', 'Case', 'Hypothesis',
  'Recommendation', 'Decision', 'Capability', 'EsoDefinition', 'EsoExecution', 'Outcome',
  'Learning', 'Risk', 'CapabilityProficiency', 'CapabilityTask', 'KnowledgeAsset', 'Policy',
  'Role', 'ImportJob',
];

const RECOMMENDATION_STATUSES = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'];

function DiscoveryRow({ discovery }: { discovery: Discovery }) {
  if (discovery.kind === 'indirect') {
    return (
      <div style={{ fontSize: 12, padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
        <code>{discovery.source_label}:{discovery.source_id}</code>
        {' '}↔ (via {discovery.bridge_label}:{discovery.bridge_id}, {discovery.path_types.join(' → ')}) ↔{' '}
        <code>{discovery.target_label}:{discovery.target_id}</code>
        <span style={{ color: '#64748b', marginLeft: 8 }}>{discovery.path_count} path(s)</span>
      </div>
    );
  }
  return (
    <div style={{ fontSize: 12, padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
      <code>{discovery.source_label}:{discovery.source_id}</code> ↔ <code>{discovery.target_label}:{discovery.target_id}</code>
      <span style={{ color: '#64748b', marginLeft: 8 }}>
        {discovery.common_neighbors} common neighbor(s) · structural score {discovery.structural_score}
      </span>
    </div>
  );
}

function ExploreSection({ tenantId }: { tenantId: string }) {
  const [label, setLabel] = useState('Student');
  const [mode, setMode] = useState<DiscoverMode>('indirect');
  const [discoveries, setDiscoveries] = useState<Discovery[] | null>(null);
  const [centrality, setCentrality] = useState<CentralityNode[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ran, setRan] = useState(false);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    setRan(true);
    try {
      const [discoverResult, centralityResult] = await Promise.all([
        relationshipAnalyticsApi.discover(tenantId, label, mode, 25),
        relationshipAnalyticsApi.centrality(tenantId, label, 10),
      ]);
      setDiscoveries(discoverResult.discoveries);
      setCentrality(centralityResult.nodes);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The discovery query failed.');
      setDiscoveries(null);
      setCentrality(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId, label, mode]);

  return (
    <Card>
      <CardBody>
        <h3 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>Explore</h3>
        <p style={{ margin: '0 0 12px', fontSize: 12, color: '#64748b' }}>
          Runs live against this tenant's graph — nothing here is stored. Indirect finds a path with no direct edge;
          missing finds pairs that share neighbors but aren't connected; centrality ranks nodes by how connected they are.
        </p>

        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <Field label="Node label">
            <Select value={label} onChange={(e) => setLabel(e.target.value)}>
              {KNOWN_LABELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Discovery mode">
            <Select value={mode} onChange={(e) => setMode(e.target.value as DiscoverMode)}>
              <option value="indirect">Indirect (2-hop, no direct edge)</option>
              <option value="missing">Missing (shared neighbors, triadic closure)</option>
            </Select>
          </Field>
          <Button icon={<Search size={14} />} loading={loading} onClick={() => void run()}>Run</Button>
        </div>

        {error && <div style={{ marginTop: 12 }}><Alert tone="danger">{error}</Alert></div>}

        {!loading && ran && !error && (
          <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <div>
              <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
                Discoveries ({discoveries?.length ?? 0})
              </p>
              {!discoveries || discoveries.length === 0 ? (
                <p style={{ fontSize: 12, color: '#64748b' }}>No {mode} relationships found for {label} in this tenant's graph.</p>
              ) : (
                discoveries.map((d, i) => <DiscoveryRow key={i} discovery={d} />)
              )}
            </div>
            <div>
              <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
                Most connected {label} nodes
              </p>
              {!centrality || centrality.length === 0 ? (
                <p style={{ fontSize: 12, color: '#64748b' }}>No {label} nodes with relationships were found.</p>
              ) : (
                centrality.map((n) => (
                  <div key={n.id} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between' }}>
                    <code>{n.id}</code>
                    <span style={{ color: '#64748b' }}>degree {n.degree} ({Math.round(n.normalized_degree * 100)}%)</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function RecommendationQueue({ tenantId }: { tenantId: string }) {
  const [status, setStatus] = useState('PENDING_APPROVAL');
  const [rows, setRows] = useState<RelationshipRecommendation[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await relationshipRecommendationApi.list(tenantId, status));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The recommendation queue could not be loaded.');
      setRows(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId, status]);

  useEffect(() => { void load(); }, [load]);

  const act = async (id: string, action: 'approve' | 'reject' | 'rollback') => {
    setBusyId(id);
    setRowError((prev) => ({ ...prev, [id]: '' }));
    try {
      if (action === 'approve') await relationshipRecommendationApi.approve(tenantId, id);
      else if (action === 'reject') await relationshipRecommendationApi.reject(tenantId, id);
      else await relationshipRecommendationApi.rollback(tenantId, id);
      await load();
    } catch (cause) {
      setRowError((prev) => ({ ...prev, [id]: cause instanceof Error ? cause.message : 'The action was refused by the server.' }));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardBody>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h3 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>Recommendation queue</h3>
            <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
              Candidate relationships discovered by this tenant's own graph (and, for K-12/G2G-origin rows, by
              their discovery engines) — persisted and reviewable here.
            </p>
          </div>
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              {RECOMMENDATION_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
            </Select>
          </Field>
        </div>

        <div style={{ marginTop: 12 }}>
          {loading ? (
            <p style={{ fontSize: 13, color: '#64748b' }}>Loading…</p>
          ) : error ? (
            <ErrorState message={error} onRetry={() => void load()} />
          ) : !rows || rows.length === 0 ? (
            <EmptyState title="No recommendations in this status" description="Nothing in the queue matches the selected status for this tenant." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {rows.map((r) => (
                <div key={r.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ fontSize: 13 }}>
                      <code>{r.source_label}:{r.source_id}</code>
                      {' '}—[{r.relationship_type}]→{' '}
                      <code>{r.target_label}:{r.target_id}</code>
                    </div>
                    <StatusBadge tone={r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'warning'}>
                      {r.status.replace(/_/g, ' ')}
                    </StatusBadge>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>
                    confidence {Math.round(Number(r.confidence) * 100)}% · source {r.source_product ?? 'unknown'} · method {r.discovery_method ?? 'unknown'}
                    {r.reviewed_by && <> · reviewed by {r.reviewed_by}{r.reviewed_at ? ` on ${new Date(r.reviewed_at).toLocaleString()}` : ''}</>}
                  </p>
                  {rowError[r.id] && <div style={{ marginTop: 8 }}><Alert tone="danger">{rowError[r.id]}</Alert></div>}
                  <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
                    {r.status === 'PENDING_APPROVAL' && (
                      <>
                        <Button size="sm" variant="primary" icon={<Check size={13} />} loading={busyId === r.id} onClick={() => void act(r.id, 'approve')}>
                          Approve
                        </Button>
                        <Button size="sm" variant="danger" icon={<X size={13} />} loading={busyId === r.id} onClick={() => void act(r.id, 'reject')}>
                          Reject
                        </Button>
                      </>
                    )}
                    {r.status === 'APPROVED' && (
                      <Button size="sm" variant="secondary" icon={<RotateCcw size={13} />} loading={busyId === r.id} onClick={() => void act(r.id, 'rollback')}>
                        Roll back
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

export default function RelationshipDiscoveryPanel({ tenantId }: { tenantId: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ExploreSection tenantId={tenantId} />
      <RecommendationQueue tenantId={tenantId} />
    </div>
  );
}
