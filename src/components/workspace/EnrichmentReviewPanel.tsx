import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import {
  Alert, Button, Card, CardBody, EmptyState, ErrorState, Field, StatusBadge, Textarea, TextInput,
} from '../../ui';
import {
  candidateEntityId, graphQuarantineApi, type QuarantineRecord,
} from '../../api/graphQuarantine';

/**
 * The review queue itself — one card per quarantined entity, each with its own
 * approve/reject form. See graphQuarantine.ts for the real endpoints this
 * calls and why the `jwt.cross_product`-gated routes are reachable from this
 * SPA's own session.
 */

const REASON_LABEL: Record<string, string> = {
  ambiguous_match: 'Ambiguous match',
  low_confidence: 'Low confidence',
};

interface RowState {
  targetEntityId: string;
  notes: string;
  submitting: 'approve' | 'reject' | null;
  error: string | null;
}

function defaultRowState(record: QuarantineRecord): RowState {
  const top = record.candidates[0];
  return {
    targetEntityId: top ? candidateEntityId(top.key) : '',
    notes: '',
    submitting: null,
    error: null,
  };
}

export default function EnrichmentReviewPanel({ tenantId }: { tenantId: string }) {
  const [records, setRecords] = useState<QuarantineRecord[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rowState, setRowState] = useState<Record<string, RowState>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await graphQuarantineApi.listPending(tenantId);
      setRecords(data);
      setRowState(Object.fromEntries(data.map((r) => [r.id, defaultRowState(r)])));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The quarantine queue could not be loaded.');
      setRecords(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { void load(); }, [load]);

  const updateRow = (id: string, patch: Partial<RowState>) => {
    setRowState((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const approve = async (record: QuarantineRecord) => {
    const state = rowState[record.id];
    if (!state?.targetEntityId.trim()) {
      updateRow(record.id, { error: 'Enter which existing entity this should resolve to.' });
      return;
    }
    updateRow(record.id, { submitting: 'approve', error: null });
    try {
      await graphQuarantineApi.approve(tenantId, record.id, state.targetEntityId.trim(), state.notes.trim());
      setRecords((prev) => (prev ?? []).filter((r) => r.id !== record.id));
    } catch (cause) {
      updateRow(record.id, {
        submitting: null,
        error: cause instanceof Error ? cause.message : 'The approval was refused by the server.',
      });
      return;
    }
  };

  const reject = async (record: QuarantineRecord) => {
    const state = rowState[record.id];
    updateRow(record.id, { submitting: 'reject', error: null });
    try {
      await graphQuarantineApi.reject(tenantId, record.id, state?.notes.trim());
      setRecords((prev) => (prev ?? []).filter((r) => r.id !== record.id));
    } catch (cause) {
      updateRow(record.id, {
        submitting: null,
        error: cause instanceof Error ? cause.message : 'The rejection was refused by the server.',
      });
    }
  };

  if (loading) {
    return <p style={{ fontSize: 13, color: '#64748b' }}>Loading the quarantine queue…</p>;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => void load()} />;
  }

  if (!records || records.length === 0) {
    return (
      <EmptyState
        title="Nothing is waiting for review"
        description="No entity matches are currently ambiguous or low-confidence enough to need a steward's decision."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {records.map((record) => {
        const state = rowState[record.id] ?? defaultRowState(record);
        const busy = state.submitting !== null;

        return (
          <Card key={record.id}>
            <CardBody>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 14 }}>{record.entity_label}: {record.entity_name}</strong>
                    <StatusBadge tone="warning">{REASON_LABEL[record.quarantine_reason ?? ''] ?? record.quarantine_reason ?? 'Pending'}</StatusBadge>
                    {record.confidence !== null && (
                      <span style={{ fontSize: 12, color: '#64748b' }}>{Math.round(record.confidence * 100)}% confidence</span>
                    )}
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748b' }}>
                    External id <code>{record.external_id}</code> · {record.domain_context} · quarantined {new Date(record.created_at).toLocaleString()}
                  </p>
                </div>
              </div>

              {Object.keys(record.entityAttributes).length > 0 && (
                <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {Object.entries(record.entityAttributes).map(([key, value]) => (
                    <span key={key} style={{ fontSize: 11, color: '#475569', background: '#f1f5f9', borderRadius: 999, padding: '2px 8px' }}>
                      {key}: {String(value)}
                    </span>
                  ))}
                </div>
              )}

              <div style={{ marginTop: 12 }}>
                <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
                  Candidate matches
                </p>
                {record.candidates.length === 0 ? (
                  <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>No candidates were found — this would be a new entity, not a match.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {record.candidates.map((candidate) => (
                      <div key={candidate.key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
                        <code>{candidate.key}</code>
                        <span style={{ color: '#64748b' }}>{Math.round(candidate.score * 100)}% · {candidate.reason}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => updateRow(record.id, { targetEntityId: candidateEntityId(candidate.key) })}
                        >
                          Use this match
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {state.error && (
                <div style={{ marginTop: 12 }}>
                  <Alert tone="danger">{state.error}</Alert>
                </div>
              )}

              <div style={{ marginTop: 12, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field label="Resolves to (existing entity id)" help={`Matched against ${record.entity_label} in this tenant's graph.`}>
                  <TextInput
                    value={state.targetEntityId}
                    disabled={busy}
                    onChange={(e) => updateRow(record.id, { targetEntityId: e.target.value, error: null })}
                    placeholder="e.g. stu-1"
                  />
                </Field>
                <Field label="Notes (optional)">
                  <Textarea
                    value={state.notes}
                    disabled={busy}
                    onChange={(e) => updateRow(record.id, { notes: e.target.value })}
                    rows={1}
                    style={{ minHeight: 38 }}
                  />
                </Field>
                <Button
                  variant="primary"
                  icon={<Check size={14} />}
                  loading={state.submitting === 'approve'}
                  disabled={busy}
                  onClick={() => void approve(record)}
                >
                  Approve match
                </Button>
                <Button
                  variant="danger"
                  icon={<X size={14} />}
                  loading={state.submitting === 'reject'}
                  disabled={busy}
                  onClick={() => void reject(record)}
                >
                  Reject
                </Button>
              </div>
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}
