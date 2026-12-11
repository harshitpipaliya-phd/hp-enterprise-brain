import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MemoryDetail } from '../src/components/knowledge/MemoryDetail';
import { ApiError } from '../src/api/client';
import type { MemoryDetailData } from '../src/api/organizationalMemory';

/**
 * Phase 6/7 RAG + GraphRAG — "Explain this decision's lineage" is the real
 * frontend caller OrganizationalMemoryController::decisionLineage() never
 * had before this project's own KG/CG/RAG status audit flagged it as a
 * fully-built, orphaned capability. These tests prove it is now reachable,
 * never auto-fetched, and that every narrativeStatus/error branch renders
 * its own distinct message rather than a generic failure.
 */

const decisionLineage = vi.fn();

vi.mock('../src/api/organizationalMemory', async () => {
  const actual = await vi.importActual<typeof import('../src/api/organizationalMemory')>('../src/api/organizationalMemory');
  return { ...actual, organizationalMemoryApi: { ...actual.organizationalMemoryApi, decisionLineage: (...a: unknown[]) => decisionLineage(...a) } };
});

function memoryWithDecision(): MemoryDetailData {
  return {
    id: 'mem-1', pattern: 'p', title: 'A learning', lesson: 'lesson text', domain: null,
    reusable: false, createdDate: null, confidence: 'LOW', provenance: 'OBSERVED', patternReuseCount: 0,
    outcome: { present: false, reason: 'none' },
    decision: {
      present: true, id: 'dec-1', status: 'approved', rationale: 'Because of X',
      explanation: null, decidedBy: null, confidence: 'LOW',
    },
    evidence: { supported: false, reason: null, items: [] },
    executions: [],
    similarMemories: [],
    influenced: { supported: false, reason: 'r', unlock: 'u', observedReuse: 0, observedReuseDetail: 'd', items: [] },
  };
}

beforeEach(() => { vi.clearAllMocks(); });

describe('Decision lineage (Memory detail)', () => {
  it('never calls decisionLineage until the explicit button is clicked', () => {
    render(<MemoryDetail tenantId="tenant-1" memory={memoryWithDecision()} />);
    expect(screen.getByText(/explain this decision.s lineage/i)).toBeTruthy();
    expect(decisionLineage).not.toHaveBeenCalled();
  });

  it('renders the narrative on the ok branch', async () => {
    decisionLineage.mockResolvedValue({
      origin: { label: 'Decision', id: 'dec-1', key: 'Decision:dec-1' },
      trail: [], nodeCount: 3, edgeCount: 2, memoryDocumentsFound: 1,
      narrative: 'This decision followed a signal about X.', narrativeStatus: 'ok',
    });

    render(<MemoryDetail tenantId="tenant-1" memory={memoryWithDecision()} />);
    fireEvent.click(screen.getByText(/explain this decision.s lineage/i));

    await waitFor(() => expect(decisionLineage).toHaveBeenCalledWith('tenant-1', 'dec-1'));
    expect(await screen.findByText('This decision followed a signal about X.')).toBeTruthy();
    expect(screen.getByText('3 nodes')).toBeTruthy();
    expect(screen.getByText('2 edges')).toBeTruthy();
  });

  it('shows a distinct message for no_evidence, not a generic failure', async () => {
    decisionLineage.mockResolvedValue({
      origin: { label: 'Decision', id: 'dec-1', key: 'Decision:dec-1' },
      trail: [], nodeCount: 1, edgeCount: 0, memoryDocumentsFound: 0,
      narrative: null, narrativeStatus: 'no_evidence',
    });

    render(<MemoryDetail tenantId="tenant-1" memory={memoryWithDecision()} />);
    fireEvent.click(screen.getByText(/explain this decision.s lineage/i));

    expect(await screen.findByText(/found nothing connected/i)).toBeTruthy();
  });

  it('shows a not-found message for a 404, distinct from a generic error', async () => {
    decisionLineage.mockRejectedValue(new ApiError('decision_not_found', {
      status: 404, statusText: 'Not Found', url: '', method: 'GET', responseText: '', responseJson: { error: 'decision_not_found' },
    }));

    render(<MemoryDetail tenantId="tenant-1" memory={memoryWithDecision()} />);
    fireEvent.click(screen.getByText(/explain this decision.s lineage/i));

    expect(await screen.findByText(/no longer resolves in the graph/i)).toBeTruthy();
  });

  it('shows a generic error message for anything else', async () => {
    decisionLineage.mockRejectedValue(new Error('network down'));

    render(<MemoryDetail tenantId="tenant-1" memory={memoryWithDecision()} />);
    fireEvent.click(screen.getByText(/explain this decision.s lineage/i));

    expect(await screen.findByText(/network down/i)).toBeTruthy();
  });

  it('does not render the button at all when no decision is present', () => {
    const memory = memoryWithDecision();
    memory.decision = { present: false, reason: 'no decision recorded' };

    render(<MemoryDetail tenantId="tenant-1" memory={memory} />);
    expect(screen.queryByText(/explain this decision.s lineage/i)).toBeNull();
  });
});
