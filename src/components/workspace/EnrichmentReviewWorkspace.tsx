import { ShieldAlert } from 'lucide-react';
import { PageHeader } from '../../ui';
import EnrichmentReviewPanel from './EnrichmentReviewPanel';

/**
 * Enrichment Review — the page shell around `EnrichmentReviewPanel`, same
 * shell+panel pattern as `GraphReasoningWorkspace`/`FindingsWorkspace` next
 * to it in the sidebar. Reviews entities the Enrichment Engine quarantined as
 * an ambiguous match or a below-threshold new-entity candidate
 * (`App\Domain\Graph\Enrichment\QuarantineReviewService` in hpbrain_backend —
 * confirmed real and tested, see graphQuarantine.ts).
 */
export default function EnrichmentReviewWorkspace({ tenantId }: { tenantId: string }) {
  return (
    <div>
      <PageHeader
        variant="intelligence"
        icon={<ShieldAlert />}
        eyebrow="Knowledge"
        title="Enrichment Review"
        description="Entity matches the Enrichment Engine could not resolve on its own — approve the correct match, or reject it, before anything is written to the graph."
      />

      <div style={{ marginTop: 16 }}>
        <EnrichmentReviewPanel tenantId={tenantId} />
      </div>
    </div>
  );
}
