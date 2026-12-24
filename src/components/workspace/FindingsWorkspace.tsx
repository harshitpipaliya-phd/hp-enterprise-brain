import { ClipboardCheck } from 'lucide-react';
import { PageHeader } from '../../ui';
import FindingsPanel from './FindingsPanel';

/**
 * Findings — the page shell around `FindingsPanel`, same pattern as
 * `GraphReasoningWorkspace`/`GraphReasoningPanel` next to it in the
 * Intelligence Loop section, minus the subject picker: the Finding contract
 * is composed tenant-wide (every registered FindingSource for this
 * organization), not per-subject.
 */
export default function FindingsWorkspace({ tenantId }: { tenantId: string }) {
  return (
    <div>
      <PageHeader
        variant="intelligence"
        icon={<ClipboardCheck />}
        eyebrow="Intelligence Loop"
        title="Findings"
        description="Every finding classified as a validated fact, a hypothesis or a prediction, each with its own evidence and disclosed limitations — the same contract K-12 and G2G expose over their own data."
      />

      <div style={{ marginTop: 16 }}>
        <FindingsPanel tenantId={tenantId} />
      </div>
    </div>
  );
}
