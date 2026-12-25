import { Waypoints } from 'lucide-react';
import { PageHeader } from '../../ui';
import RelationshipDiscoveryPanel from './RelationshipDiscoveryPanel';

/**
 * Relationship Discovery — the page shell around `RelationshipDiscoveryPanel`,
 * same shell+panel pattern as the other Knowledge-section screens. Combines
 * two real hpbrain_backend engines: ad-hoc graph analytics
 * (`GraphAnalyticsController`) and the persisted relationship-recommendation
 * review queue (`RelationshipRecommendationController`) — see
 * relationshipDiscovery.ts for the confirmed-live endpoints.
 */
export default function RelationshipDiscoveryWorkspace({ tenantId }: { tenantId: string }) {
  return (
    <div>
      <PageHeader
        variant="intelligence"
        icon={<Waypoints />}
        eyebrow="Knowledge"
        title="Relationship Discovery"
        description="Indirect and missing relationships discovered live in this tenant's graph, plus the persisted queue of candidate relationships awaiting review."
      />

      <div style={{ marginTop: 16 }}>
        <RelationshipDiscoveryPanel tenantId={tenantId} />
      </div>
    </div>
  );
}
