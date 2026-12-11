import { describe, expect, it } from 'vitest';
import { countText, groundedOfTotal, NOT_AVAILABLE, reportedCount } from '../src/components/signal/loopFigures';

describe('loop figures', () => {
  it('shows a missing count as an em dash, never 0', () => {
    expect(countText(undefined)).toBe(NOT_AVAILABLE);
    expect(countText(null)).toBe(NOT_AVAILABLE);
    expect(countText(Number.NaN)).toBe(NOT_AVAILABLE);
    expect(reportedCount(undefined)).toBeNull();
  });

  it('keeps a genuine zero as 0', () => {
    expect(countText(0)).toBe('0');
    expect(reportedCount(0)).toBe(0);
    expect(groundedOfTotal(0, 5)).toBe('0 of 5');
  });

  it('formats grounded of total and refuses to guess either side', () => {
    expect(groundedOfTotal(3, 12)).toBe('3 of 12');
    expect(groundedOfTotal(undefined, 12)).toBe(NOT_AVAILABLE);
    expect(groundedOfTotal(3, undefined)).toBe(NOT_AVAILABLE);
  });
});
