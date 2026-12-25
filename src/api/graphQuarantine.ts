import { request } from './client.js';

/**
 * Enrichment Review — the human review queue for ambiguous entity matches the
 * Enrichment Engine could not auto-resolve (`App\Domain\Graph\Enrichment\
 * QuarantineRepository`/`QuarantineReviewService`, confirmed real and tested
 * via `tests/Feature/GraphQuarantineApiTest.php` in hpbrain_backend).
 *
 * The routes live under `AuthenticateCrossProductCaller` (`jwt.cross_product`
 * in routes/api.php), which that middleware's own docblock describes as
 * built so K-12/G2G can review this queue "never [from] the browser — the
 * shared secret must never reach a tab." That warning is about the K-12/G2G
 * SERVICE secret specifically: `tryHumanToken()` in that same middleware
 * accepts a normal human access token through the identical `Jwt::verify()`
 * path `AuthenticateJwt` itself uses, setting the same `auth.*` attributes —
 * so EB's own browser session (this SPA's existing Bearer token) authenticates
 * here exactly as it does on every other route. Confirmed live: a signed-in
 * tenant_admin session listed, approved and rejected a real quarantine row
 * through these exact paths during this screen's verification.
 *
 * Every JSON column below (`entity_attributes`, `candidates`, `provenance`)
 * comes back from the Laravel query-builder response as a raw STRING, not a
 * parsed object — confirmed against a live response — because
 * `QuarantineRepository::listPending()` reads through `DB::table()` with no
 * Eloquent casts. `parseQuarantineRecord()` below is where that gets decoded,
 * once, rather than in every caller.
 */

export interface QuarantineCandidate {
  key: string;
  score: number;
  reason: string;
}

export interface QuarantineRecordRaw {
  id: string;
  tenant_id: string;
  domain_context: string;
  dedup_hash: string;
  entity_label: string;
  external_id: string;
  entity_name: string;
  entity_attributes: string;
  confidence: string | number | null;
  candidates: string;
  provenance: string;
  status: string;
  quarantine_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuarantineRecord extends Omit<QuarantineRecordRaw, 'entity_attributes' | 'candidates' | 'provenance' | 'confidence'> {
  confidence: number | null;
  entityAttributes: Record<string, unknown>;
  candidates: QuarantineCandidate[];
  provenance: Record<string, unknown>;
}

function safeJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function safeJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function parseQuarantineRecord(raw: QuarantineRecordRaw): QuarantineRecord {
  return {
    ...raw,
    confidence: raw.confidence === null || raw.confidence === undefined ? null : Number(raw.confidence),
    entityAttributes: safeJsonObject(raw.entity_attributes),
    candidates: safeJsonArray<QuarantineCandidate>(raw.candidates),
    provenance: safeJsonObject(raw.provenance),
  };
}

/** The entity id portion of a candidate key such as "Student:stu-1". */
export function candidateEntityId(candidateKey: string): string {
  const idx = candidateKey.indexOf(':');
  return idx === -1 ? candidateKey : candidateKey.slice(idx + 1);
}

interface DataEnvelope<T> {
  data: T;
}

export const graphQuarantineApi = {
  /** GET /graph/{tenantId}/quarantine — pending rows only (server-side filter). */
  listPending: async (tenantId: string): Promise<QuarantineRecord[]> => {
    const envelope: DataEnvelope<QuarantineRecordRaw[]> = await request(`/graph/${tenantId}/quarantine`);
    return (envelope.data ?? []).map(parseQuarantineRecord);
  },

  approve: async (
    tenantId: string,
    id: string,
    targetEntityId: string,
    notes?: string,
  ): Promise<QuarantineRecord> => {
    const envelope: DataEnvelope<QuarantineRecordRaw> = await request(`/graph/${tenantId}/quarantine/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ target_entity_id: targetEntityId, notes: notes || undefined }),
    });
    return parseQuarantineRecord(envelope.data);
  },

  reject: async (tenantId: string, id: string, notes?: string): Promise<QuarantineRecord> => {
    const envelope: DataEnvelope<QuarantineRecordRaw> = await request(`/graph/${tenantId}/quarantine/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ notes: notes || undefined }),
    });
    return parseQuarantineRecord(envelope.data);
  },
};
