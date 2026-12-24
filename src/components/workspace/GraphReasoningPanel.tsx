import { useCallback, useEffect, useState } from 'react';
import { graphReasonApi, type Finding, type FindingSubjectType, type GraphReasonResult } from '../../api/graphReason';

/**
 * graph.reason results for one subject — the first frontend consumer of this
 * capability for EB. Every finding is a live, unpersisted read from the
 * existing EntityIntelligenceComposer / OrganizationScorecard /
 * IntelligenceSummaryComposer chain, never a stored recommendation, which is
 * why it is marked "not yet reviewed" rather than carrying a decision action
 * (those live on the Recommendation Engine screen, a different capability).
 *
 * Not yet wired into App.tsx's view switcher — that file is a large, shared
 * component every other view also depends on, and this was built and
 * verified against the live backend route/tests, not against that switcher.
 * Mounting it is a one-line addition (a new `LazyView` entry, same as every
 * sibling view already there) for whoever adds the navigation entry.
 */

const SEVERITY_TONE: Record<string, string> = {
  critical: '#fee2e2',
  high: '#ffedd5',
  attention: '#fef3c7',
  info: '#f1f5f9',
};

function FindingCard({ finding }: { finding: Finding }) {
  const tone = SEVERITY_TONE[finding.severity] ?? SEVERITY_TONE.info;

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 16, background: '#fff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ background: tone, borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 600, textTransform: 'capitalize' }}>
          {finding.severity}
        </span>
        <span style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase' }}>{finding.domain}</span>
      </div>
      <h4 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 600 }}>{finding.headline}</h4>
      {finding.narrative && finding.narrative !== finding.headline && (
        <p style={{ margin: '0 0 8px', fontSize: 13, color: '#334155' }}>{finding.narrative}</p>
      )}
      {finding.finding_type && (
        <p style={{ margin: '0 0 4px', fontSize: 11, color: '#94a3b8' }}>Type: {finding.finding_type}</p>
      )}
      {finding.evidence.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#64748b' }}>
          {finding.evidence.map((item, index) => (
            <li key={index}>{JSON.stringify(item)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function GraphReasoningPanel({
  tenantId,
  subjectType,
  subjectId,
}: {
  tenantId: string;
  subjectType: FindingSubjectType;
  subjectId: string;
}) {
  const [result, setResult] = useState<GraphReasonResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await graphReasonApi.reason(tenantId, subjectType, subjectId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The reasoning request failed.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId, subjectType, subjectId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <p style={{ fontSize: 13, color: '#64748b' }}>Running detectors…</p>;
  }

  if (error) {
    return <p style={{ fontSize: 13, color: '#b91c1c' }}>{error}</p>;
  }

  if (!result) {
    return null;
  }

  if (result.restricted) {
    return (
      <p style={{ fontSize: 13, color: '#92400e', background: '#fef3c7', borderRadius: 8, padding: 12 }}>
        {result.reason ?? 'This request is outside your assigned scope.'}
      </p>
    );
  }

  if (result.findings.length === 0) {
    return <p style={{ fontSize: 13, color: '#64748b' }}>No findings right now — every detector ran and none crossed its threshold.</p>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {result.findings.map((finding) => (
        <FindingCard key={finding.signal_key} finding={finding} />
      ))}
    </div>
  );
}
