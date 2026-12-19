/**
 * Enterprise Brain (EB) Knowledge Graph Enrichment & Quarantine Review Client.
 * Connects C:\hp-enterprise-brain workflows to the hpbrain_backend Enrichment Engine
 * and Quarantine Review API (/api/v1/graph/{tenantId}/quarantine*).
 */

export type EnrichmentSourceType = 'connector' | 'document' | 'system_activity';

export interface EnrichmentPayload {
  source_id?: string;
  source_name?: string;
  [key: string]: unknown;
}

const getBaseUrl = (): string =>
  process.env.NEXT_PUBLIC_HPBRAIN_API_URL || process.env.HPBRAIN_API_URL || 'http://localhost:8000';

export async function listQuarantine(tenantId: string, token?: string): Promise<unknown[]> {
  const res = await fetch(`${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/quarantine`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Failed to list quarantine: ${res.status}`);
  const json = await res.json();
  return json.data ?? [];
}

export async function approveQuarantine(
  tenantId: string,
  quarantineId: string,
  targetEntityId: string,
  notes?: string,
  token?: string,
): Promise<unknown> {
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/quarantine/${encodeURIComponent(quarantineId)}/approve`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ target_entity_id: targetEntityId, notes }),
    },
  );
  if (!res.ok) throw new Error(`Failed to approve quarantine: ${res.status}`);
  return res.json();
}

export async function rejectQuarantine(
  tenantId: string,
  quarantineId: string,
  notes?: string,
  token?: string,
): Promise<unknown> {
  const res = await fetch(
    `${getBaseUrl()}/api/v1/graph/${encodeURIComponent(tenantId)}/quarantine/${encodeURIComponent(quarantineId)}/reject`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ notes }),
    },
  );
  if (!res.ok) throw new Error(`Failed to reject quarantine: ${res.status}`);
  return res.json();
}
