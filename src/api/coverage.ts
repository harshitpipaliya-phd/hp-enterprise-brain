import { request } from './client.js';

/**
 * Organization data coverage — how far this tenant's data has travelled through
 * the Brain, reported as SEPARATE axes that are never blended into one score.
 * Every `supported: false` carries a `reason`; the client shows the reason,
 * never a zero.
 */

export interface CoverageUnsupported {
  supported: false;
  reason: string;
}

export interface CoverageSource {
  sourceKey: string | null;
  displayName: string | null;
  sourceType: string | null;
  universalEntity: string | null;
  isActive: boolean;
  lastSyncedAt: string | null;
}

export interface SourceDiscovery {
  universalEntities: {
    total: number;
    mapped: number;
    mappedEntities: string[];
    unmappedEntities: string[];
    coveragePct: number | null;
  };
  configuredSources: CoverageSource[];
  configuredSourceCount: number;
  activeSourceCount: number;
}

export interface RecordProcessing {
  supported: boolean;
  reason?: string | null;
  byStatus?: Record<string, number>;
  totalJobs?: number;
  totalRowsSubmitted?: number;
  rowsProcessed?: number;
  rowsSucceeded?: number;
  rowsFailed?: number;
  rowsDuplicate?: number;
  processingCoveragePct?: number | null;
  lastSuccessfulImportAt?: string | null;
  exclusionSamples?: string[];
}

export interface FieldCompletenessDataset {
  dataset: string | null;
  label: string | null;
  records: number;
  fieldsPresent: number;
  fieldsTotal: number;
  completenessPct: number | null;
  missingFields: string[];
}

export interface FieldCompleteness {
  supported: boolean;
  reason?: string | null;
  overallPct?: number | null;
  datasets?: FieldCompletenessDataset[];
}

export interface DataQuality {
  supported: boolean;
  reason?: string | null;
  cleanRatePct?: number | null;
  errorRatePct?: number | null;
  duplicateRatePct?: number | null;
  exclusionSamples?: string[];
}

export interface Freshness {
  datasets: Array<{
    dataset: string | null;
    label: string | null;
    earliest: string | null;
    latest: string | null;
    lastIngestedAt: string | null;
    spanDays: number | null;
    daysSinceLastIngest: number | null;
  }>;
  configuredSources: Array<{
    sourceKey: string | null;
    lastSyncedAt: string | null;
    daysSinceLastSync: number | null;
    isStale: boolean | null;
  }>;
  staleAfterDays: number;
}

export interface GraphLabelCoverage {
  label: string;
  family?: string | null;
  nodeCount: number | null;
  reachableFromOverview: boolean;
  status: string;
  note?: string | null;
}

export interface GraphSparsity {
  supported: boolean;
  reason?: string | null;
  totalLabels?: number;
  populatedLabels?: number;
  isolatedLabels?: number;
  isolatedLabelNames?: string[];
  coveragePct?: number | null;
  labels?: GraphLabelCoverage[];
}

export type PipelineStageKey =
  | 'source' | 'connection' | 'mapping' | 'import' | 'storage' | 'intelligence' | 'graph' | 'api';

export type PipelineStatus =
  | 'ok' | 'attention' | 'broken' | 'pending' | 'unverified' | 'not_configured' | 'not_applicable';

export interface PipelineEvidence {
  label: string;
  value: string | number | null;
  note?: string | null;
}

export interface PipelineStage {
  key: PipelineStageKey;
  label: string;
  status: PipelineStatus;
  summary: string;
  evidence: PipelineEvidence[];
}

export interface PipelineHealth {
  healthy: number;
  attention: number;
  broken: number;
  pending: number;
  unverified: number;
  notApplicable: number;
  countedStages: number;
  totalStages: number;
  basis?: string | null;
}

export interface CoveragePipeline {
  stages: PipelineStage[];
  health: PipelineHealth;
}

export interface CoverageReport {
  tenantId: string;
  computedAt: string;
  sourceDiscovery: SourceDiscovery;
  recordProcessing: RecordProcessing;
  fieldCompleteness: FieldCompleteness;
  dataQuality: DataQuality;
  freshness: Freshness;
  graphSparsity: GraphSparsity;
  definitions: Record<string, string>;
  /** Absent from a server that predates the pipeline contract. */
  pipeline?: CoveragePipeline | null;
}

export const coverageApi = {
  get: (tenantId: string, fresh = false): Promise<CoverageReport> =>
    request(
      `/operations/${encodeURIComponent(tenantId)}/coverage${fresh ? '?fresh=1' : ''}`,
      fresh ? { cacheTtlMs: 0 } : {},
    ) as Promise<CoverageReport>,
};
