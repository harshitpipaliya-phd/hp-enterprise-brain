import { useCallback, useEffect, useState } from 'react';
import { findingsApi, type ClassifiedFinding, type ClassifiedFindingClassification, type FindingsResult } from '../../api/findings';

/**
 * The Finding contract's result list for one tenant — grouped by
 * classification so a VALIDATED_FACT never visually blends with an
 * unreviewed HYPOTHESIS. Read-only: a finding that should become an action
 * already reaches a human through its own existing queue (the Recommendation
 * Engine screen, or Relationship Recommendations) — this panel is for seeing
 * what the engine found, not for deciding on it.
 */

const CLASSIFICATION_LABELS: Record<ClassifiedFindingClassification, string> = {
  VALIDATED_FACT: 'Validated fact',
  HYPOTHESIS: 'Hypothesis',
  PREDICTION: 'Prediction',
};

const CLASSIFICATION_TONE: Record<ClassifiedFindingClassification, string> = {
  VALIDATED_FACT: '#dcfce7',
  HYPOTHESIS: '#fef3c7',
  PREDICTION: '#dbeafe',
};

function FindingCard({ finding }: { finding: ClassifiedFinding }) {
  const tone = CLASSIFICATION_TONE[finding.classification];

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 16, background: '#fff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
        <span style={{ background: tone, borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>
          {CLASSIFICATION_LABELS[finding.classification]}
        </span>
        <span style={{ fontSize: 11, color: '#64748b', textTransform: 'uppercase' }}>
          {finding.finding_type.replace(/_/g, ' ')}
        </span>
        {finding.confidence !== null && (
          <span style={{ fontSize: 11, color: '#475569', fontWeight: 600 }}>
            {Math.round(finding.confidence * 100)}% confidence
          </span>
        )}
      </div>
      <h4 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 600 }}>{finding.statement}</h4>
      <p style={{ margin: '0 0 8px', fontSize: 12, color: '#64748b' }}>{finding.confidence_basis.explanation}</p>
      {finding.evidence.length > 0 && (
        <ul style={{ margin: '0 0 8px', paddingLeft: 18, fontSize: 12, color: '#64748b' }}>
          {finding.evidence.slice(0, 4).map((item, index) => (
            <li key={index}>{item.summary}</li>
          ))}
        </ul>
      )}
      {finding.limitations.length > 0 && (
        <div style={{ background: '#f8fafc', borderRadius: 6, padding: '6px 10px' }}>
          {finding.limitations.map((limitation, index) => (
            <p key={index} style={{ margin: 0, fontSize: 11, color: '#64748b' }}>{limitation}</p>
          ))}
        </div>
      )}
    </div>
  );
}

export default function FindingsPanel({ tenantId }: { tenantId: string }) {
  const [result, setResult] = useState<FindingsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await findingsApi.retrieve(tenantId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The findings request failed.');
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <p style={{ fontSize: 13, color: '#64748b' }}>Reading findings…</p>;
  }

  if (error) {
    return <p style={{ fontSize: 13, color: '#b91c1c' }}>{error}</p>;
  }

  if (!result) {
    return null;
  }

  const groups: Record<ClassifiedFindingClassification, ClassifiedFinding[]> = {
    VALIDATED_FACT: [],
    HYPOTHESIS: [],
    PREDICTION: [],
  };
  for (const finding of result.findings) {
    groups[finding.classification]?.push(finding);
  }

  const notOkSources = result.sources.filter((s) => s.state !== 'ok');

  if (result.findings.length === 0) {
    return (
      <div>
        <p style={{ fontSize: 13, color: '#64748b' }}>No findings right now for this organization.</p>
        {notOkSources.length > 0 && <SourceReport sources={notOkSources} />}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {(Object.keys(groups) as ClassifiedFindingClassification[]).map((classification) =>
        groups[classification].length > 0 ? (
          <div key={classification} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
              {CLASSIFICATION_LABELS[classification]} ({groups[classification].length})
            </h3>
            {groups[classification].map((finding) => (
              <FindingCard key={finding.id} finding={finding} />
            ))}
          </div>
        ) : null,
      )}
      {notOkSources.length > 0 && <SourceReport sources={notOkSources} />}
    </div>
  );
}

function SourceReport({ sources }: { sources: Array<{ key: string; state: string; reason?: string | null }> }) {
  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 14px', background: '#f8fafc' }}>
      <p style={{ margin: '0 0 4px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8' }}>
        Sources with nothing to report
      </p>
      {sources.map((source) => (
        <p key={source.key} style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
          {source.key}: {source.reason ?? source.state}
        </p>
      ))}
    </div>
  );
}
