import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AIAssistant from '../src/components/workspace/AIAssistant';

/**
 * The new stateless "Grounded Q&A" box in ContextPanel calls
 * knowledge/{tenantId}/ask directly. It must stay provably independent of
 * the existing "Scoped Conversation" tab (conversationApi) — a different,
 * older, persisted-session pathway that knows nothing about
 * documentsFound/answerStatus/sources.
 */

const businessSearch = vi.fn();
const graphSearch = vi.fn();
const knowledgeAsk = vi.fn();
const createSession = vi.fn();
const sendMessage = vi.fn();

vi.mock('../src/api/intelligence', () => ({ api: { search: (...a: unknown[]) => businessSearch(...a) } }));
vi.mock('../src/api/graph', () => ({ graphApi: { search: (...a: unknown[]) => graphSearch(...a) } }));
vi.mock('../src/api/contextGraph', async () => {
  const actual = await vi.importActual<typeof import('../src/api/contextGraph')>('../src/api/contextGraph');
  return { ...actual, contextGraphApi: { show: vi.fn().mockResolvedValue({ subjectType: 'Person', subjectId: 'person-1', layers: { identity: null, activity: [], relationships: { nodes: [], edges: [] }, history: [] } }) } };
});
vi.mock('../src/api/knowledgeAsk', () => ({ knowledgeAskApi: { ask: (...a: unknown[]) => knowledgeAsk(...a) } }));
vi.mock('../src/api/ai', () => ({
  aiApi: { providers: vi.fn().mockResolvedValue({ providers: [] }), executions: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../src/api/conversation', () => ({
  conversationApi: {
    createSession: (...a: unknown[]) => createSession(...a),
    listSessions: vi.fn().mockResolvedValue([]),
    searchSessions: vi.fn().mockResolvedValue([]),
    getMessages: vi.fn().mockResolvedValue([]),
    listPromptTemplates: vi.fn().mockResolvedValue([]),
    sendMessage: (...a: unknown[]) => sendMessage(...a),
    setPinned: vi.fn(),
    rename: vi.fn(),
    deleteSession: vi.fn(),
  },
}));

const askBox = () => screen.findByPlaceholderText(/ask a grounded question/i);

const selectSignalResult = async () => {
  graphSearch.mockResolvedValue({ results: [] });
  businessSearch.mockResolvedValue({
    results: [{ entityType: 'Signal', id: 'sig-1', headline: 'A signal', record: {} }],
  });

  render(<AIAssistant tenantId="tenant-1" context={null} />);

  const input = await screen.findByPlaceholderText(/find the screen object/i);
  fireEvent.change(input, { target: { value: 'signal' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));

  await screen.findByText('ID: sig-1');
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
});

describe('Grounded Q&A box', () => {
  it('asks without subject options for a non-Person/Organization result', async () => {
    knowledgeAsk.mockResolvedValue({ query: 'q', documentsFound: 0, answer: 'hi', answerStatus: 'ok_no_evidence', sources: [] });
    await selectSignalResult();

    fireEvent.change(await askBox(), { target: { value: 'what happened' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await waitFor(() => expect(knowledgeAsk).toHaveBeenCalledWith('tenant-1', 'what happened', {}));
  });

  it('includes subjectType/subjectId when the result is a Person', async () => {
    knowledgeAsk.mockResolvedValue({ query: 'q', documentsFound: 1, answer: 'hi', answerStatus: 'ok', sources: [{ id: 's1', type: 'Signal', score: 0.7, excerpt: 'an excerpt' }] });
    await selectPersonResult();

    fireEvent.change(await askBox(), { target: { value: 'tell me about them' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await waitFor(() => expect(knowledgeAsk).toHaveBeenCalledWith('tenant-1', 'tell me about them', { subjectType: 'Person', subjectId: 'person-1' }));
  });

  it('renders the answer and its sources on the ok branch', async () => {
    knowledgeAsk.mockResolvedValue({
      query: 'q', documentsFound: 1, answer: 'Here is the grounded answer', answerStatus: 'ok',
      sources: [{ id: 's1', type: 'Signal', score: 0.7, excerpt: 'an excerpt' }],
    });
    await selectSignalResult();

    fireEvent.change(await askBox(), { target: { value: 'q' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(await screen.findByText('Here is the grounded answer')).toBeTruthy();
    expect(await screen.findByText(/Sources \(1\)/)).toBeTruthy();
    expect(await screen.findByText('an excerpt')).toBeTruthy();
  });

  it('shows a distinct message for ai_not_configured, without a sources list', async () => {
    knowledgeAsk.mockResolvedValue({ query: 'q', documentsFound: 0, answer: null, answerStatus: 'ai_not_configured' });
    await selectSignalResult();

    fireEvent.change(await askBox(), { target: { value: 'q' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(await screen.findByText(/AI is not configured/i)).toBeTruthy();
    expect(screen.queryByText(/Sources/)).toBeNull();
  });

  it('clears the previous answer when the reader selects a different result', async () => {
    knowledgeAsk.mockResolvedValue({ query: 'q', documentsFound: 0, answer: 'first answer', answerStatus: 'ok_no_evidence', sources: [] });
    await selectSignalResult();

    fireEvent.change(await askBox(), { target: { value: 'q' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await screen.findByText('first answer');

    businessSearch.mockResolvedValue({
      results: [{ entityType: 'Signal', id: 'sig-2', headline: 'Another signal', record: {} }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await screen.findByText('ID: sig-2');

    expect(screen.queryByText('first answer')).toBeNull();
  });

  it('never touches the Scoped Conversation pathway', async () => {
    knowledgeAsk.mockResolvedValue({ query: 'q', documentsFound: 0, answer: 'hi', answerStatus: 'ok_no_evidence', sources: [] });
    await selectSignalResult();

    fireEvent.change(await askBox(), { target: { value: 'q' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await screen.findByText('hi');

    expect(createSession).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
