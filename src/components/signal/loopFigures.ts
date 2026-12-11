/**
 * Presentation of the signal-stage figures of `operations/{tenant}/loop`.
 *
 * Backend contract (IntelligenceLoopMetrics::signals): when `supported` is true
 * every count below is always present, and a genuine zero is sent as 0. When
 * `supported` is false the counts are omitted entirely. A count that is absent
 * is therefore "not reported", never zero, and must not be drawn as 0.
 */
export const NOT_AVAILABLE = '—';
export const NOT_AVAILABLE_TITLE = 'Not reported by the server for this organization';

/** The count when the server reported one, otherwise null. */
export function reportedCount(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** A reported count as text ("0" stays "0"); an absent one as an em dash. */
export function countText(value: number | null | undefined): string {
  const n = reportedCount(value);
  return n === null ? NOT_AVAILABLE : n.toLocaleString();
}

/** "<grounded> of <total>", or an em dash when either figure is not reported. */
export function groundedOfTotal(grounded: number | null | undefined, total: number | null | undefined): string {
  const g = reportedCount(grounded);
  const t = reportedCount(total);
  return g === null || t === null ? NOT_AVAILABLE : `${g.toLocaleString()} of ${t.toLocaleString()}`;
}
