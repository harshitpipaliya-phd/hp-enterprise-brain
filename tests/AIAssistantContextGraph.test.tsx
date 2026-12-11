import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AIAssistant from '../src/components/workspace/AIAssistant';

/**
 * ContextPanel (the "Context Search" tab's right rail) now fetches the real
 * backend Context Graph (GET context-graph/{tenantId}/{subjectType}/{subjectId})
 * when the selected result is a Person or Organization. Before this change
 * nothing in the frontend called that endpoint at all.
 */

const businessSearch = vi.fn();
const graphSearch = vi.fn();
const contextGraphShow = vi.fn();

vi.mock('../src/api/intelligence', () => ({ api: { search: (...a: unknown[]) => businessSearch(...a) } }));
vi.mock('../src/api/graph', () => ({ graphApi: { search: (...a: unknown[]) => graphSearch(...a) } }));
vi.mock('../src/api/contextGraph', async () => {
  const actual = await vi.importActual<typeof import('../src/api/contextGraph')>('../src/api/contextGraph');
  return { ...actual, contextGraphApi: { show: (...a: unknown[]) => contextGraphShow(...a) } };
});
vi.mock('../src/api/knowledgeAsk', () => ({ knowledgeAskApi: { ask: vi.fn() } }));
vi.mock('../src/api/ai', () => ({
  aiApi: { providers: vi.fn().mockResolvedValue({ providers: [] }), executions: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../src/api/conversation', () => ({
  conversationApi: {
    createSession: vi.fn(),
    listSessions: vi.fn().mockResolvedValue([]),
    searchSessions: vi.fn().mockResolvedValue([]),
    getMessages: vi.fn().mockResolvedValue([]),
    listPromptTemplates: vi.fn().mockResolvedValue([]),
    sendMessage: vi.fn(),
    setPinned: vi.fn(),
    rename: vi.fn(),
    deleteSession: vi.fn(),
  },
}));

const contextGraphPayload = {
  subjectType: 'Person',
  subjectId: 'person-1',
  layers: {
    identity: { node: { title: 'Jordan Rivers', subtitle: 'Engineering' }, facts: [{ label: 'Role', value: 'Engineer' }], connections: [] },
    activity: [{ id: 'sig-1', label: 'Signal', summary: 'cost-overrun signal, open' }],
    relationships: { nodes: [{}, {}], edges: [{}] },
    history: [{ id: 'out-1', type: 'Outcome', summary: 'Outcome: resolved (confidence 0.8)' }],
  },
};

const selectPersonResult = async () => {
  graphSearch.mockResolvedValue({
    results: [{ labels: ['Person'], properties: { id: 'person-1', name: 'Jordan Rivers' } }],
  });
  businessSearch.mockResolvedValue({ results: [] });

  render(<AIAssistant tenantId="tenant-1" context={null} />);

  const input = await screen.findByPlaceholderText(/find the screen object/i);
  fireEvent.change(input, { target: { value: 'jordan' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));

  await screen.findByText('ID: person-1');
};

beforeEach(() => {
  vi.clearAllMocks();
  contextGraphShow.mockResolvedValue(contextGraphPayload);
});

describe('ContextPanel Context Graph', () => {
  it('fetches the context graph for a selected Person result', async () => {
    await selectPersonResult();

    await waitFor(() => expect(contextGraphShow).toHaveBeenCalledWith('tenant-1', 'Person', 'person-1'));
  });

  it('renders identity, activity, relationships and history from the response', async () => {
    await selectPersonResult();

    expect(await screen.findByText('Jordan Rivers — Engineering')).toBeTruthy();
    expect(await screen.findByText(/cost-overrun signal, open/)).toBeTruthy();
    expect(await screen.findByText(/2 nodes . 1 edges/)).toBeTruthy();
    expect(await screen.findByText(/resolved \(confidence 0.8\)/)).toBeTruthy();
  });

  it('shows a 503 error distinctly from a 422 error', async () => {
    contextGraphShow.mockRejectedValueOnce({ status: 503, message: 'context_graph_unavailable' });
    await selectPersonResult();
    expect(await screen.findByText(/temporarily unavailable/i)).toBeTruthy();
  });

  it('never calls the context graph endpoint for a non-Person/Organization result', async () => {
    graphSearch.mockResolvedValue({ results: [] });
    businessSearch.mockResolvedValue({
      results: [{ entityType: 'Signal', id: 'sig-9', headline: 'A signal', record: {} }],
    });

    render(<AIAssistant tenantId="tenant-1" context={null} />);

    const input = await screen.findByPlaceholderText(/find the screen object/i);
    fireEvent.change(input, { target: { value: 'signal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await screen.findByText('ID: sig-9');
    expect(contextGraphShow).not.toHaveBeenCalled();
  });

  it('calls onExploreInGraph with the subject label and id when "Explore in Graph" is clicked', async () => {
    const onExploreInGraph = vi.fn();
    graphSearch.mockResolvedValue({
      results: [{ labels: ['Person'], properties: { id: 'person-1', name: 'Jordan Rivers' } }],
    });
    businessSearch.mockResolvedValue({ results: [] });

    render(<AIAssistant tenantId="tenant-1" context={null} onExploreInGraph={onExploreInGraph} />);

    const input = await screen.findByPlaceholderText(/find the screen object/i);
    fireEvent.change(input, { target: { value: 'jordan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    fireEvent.click(await screen.findByRole('button', { name: /explore.*in the graph/i }));
    expect(onExploreInGraph).toHaveBeenCalledWith('Person', 'person-1');
  });
});
