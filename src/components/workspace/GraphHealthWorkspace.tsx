import { HeartPulse } from 'lucide-react';
import { PageHeader } from '../../ui';
import GraphHealthPanel from './GraphHealthPanel';

/**
 * Health Monitoring — the page shell around `GraphHealthPanel`, same
 * shell+panel pattern as the other Knowledge-section screens. Backed by
 * `App\Domain\Graph\Health\GraphHealthDashboardService` and
 * `GraphChangeGovernanceService` in hpbrain_backend — see graphHealth.ts
 * for the confirmed-live endpoints and a confirmed production gap in the
 * approve/apply/rollback persistence path.
 */
export default function GraphHealthWorkspace({ tenantId }: { tenantId: string }) {
  return (
    <div>
      <PageHeader
        variant="intelligence"
        icon={<HeartPulse />}
        eyebrow="Knowledge"
        title="Health Monitoring"
        description="A quality score for this tenant's graph, the issues behind it, and the suggested fixes waiting on a decision."
      />

      <div style={{ marginTop: 16 }}>
        <GraphHealthPanel tenantId={tenantId} />
      </div>
    </div>
  );
}
