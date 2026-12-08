import { useState, type ReactNode } from 'react';
import { Loader2, Sparkles } from 'lucide-react';

/**
 * Phase 6/7 RAG + GraphRAG — the one shared "explain this with the graph"
 * widget, instead of a copy per screen. Every completeWithRag() narrator
 * built on BuildsGraphRagNarrative shares this exact contract (narrative +
 * narrativeStatus), so the button/loading/status-message machinery belongs
 * in one place — this file — not re-typed at Memory's decisionLineage, the
 * Executive Dashboard's graph briefing, and wherever the next one is wired.
 *
 * NEVER AUTO-FETCHED. Every one of these endpoints calls AiGateway and is
 * billed — `idle` is the only state on mount, whatever host renders this.
 *
 * EVERY narrativeStatus GETS ITS OWN MESSAGE, never a generic failure —
 * collapsing "the graph genuinely has nothing to ground this on" into the
 * same text as "the AI provider isn't configured" hides a difference the
 * reader needs to act on.
 *
 * A HOST-SPECIFIC "NOT FOUND" IS NOT THIS PANEL'S JOB. Some callers (decision
 * lineage) have a real entity-not-found case the endpoint signals as a 404,
 * not as a narrativeStatus — `onNotFound` lets that host supply its own
 * message for exactly that thrown case, without this panel knowing anything
 * about decisions, briefings, or any other specific endpoint.
 */
export type GraphRagNarrativeStatus = 'ok' | 'no_evidence' | 'ai_not_configured' | 'ai_call_failed' | 'ai_response_not_json';

export interface GraphRagNarrativeResult {
  narrative: string | null;
  narrativeStatus: GraphRagNarrativeStatus;
}

const STATUS_MESSAGE: Record<Exclude<GraphRagNarrativeStatus, 'ok'>, string> = {
  no_evidence: 'The graph found nothing connected to ground an explanation in.',
  ai_not_configured: 'No AI provider is configured for this tenant, so no narrative could be generated.',
  ai_call_failed: 'The AI provider call failed, so no narrative could be generated.',
  ai_response_not_json: 'The AI provider returned an unexpected response, so no narrative could be generated.',
};

export function GraphRagNarrativePanel<T extends GraphRagNarrativeResult>({
  label,
  loadingLabel = 'Reading the graph…',
  fetch,
  renderMeta,
  onNotFound,
  buttonClassName = 'u-btn u-btn-ghost u-btn-sm',
}: {
  /** e.g. "Explain this decision's lineage", "Graph-grounded executive briefing". */
  label: string;
  loadingLabel?: string;
  fetch: () => Promise<T>;
  /** Extra chips/figures shown above the narrative — node/edge counts, memory matches, etc. */
  renderMeta?: (result: T) => ReactNode;
  /**
   * Called with the thrown error when `fetch` rejects. Return a message
   * string to render it as a "not found"-style state instead of the generic
   * error one; return null/undefined to fall through to the generic state.
   */
  onNotFound?: (error: any) => string | null | undefined;
  buttonClassName?: string;
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'notFound' | 'error'>('idle');
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFoundMessage, setNotFoundMessage] = useState<string | null>(null);

  const run = async () => {
    setState('loading');
    setError(null);

    try {
      const data = await fetch();
      setResult(data);
      setState('done');
    } catch (e: any) {
      const notFound = onNotFound?.(e);

      if (notFound) {
        setNotFoundMessage(notFound);
        setState('notFound');
        return;
      }

      setError(e?.message ?? 'Could not reach the server.');
      setState('error');
    }
  };

  if (state === 'idle') {
    return (
      <button type="button" className={buttonClassName} onClick={() => void run()}>
        <Sparkles size={13} aria-hidden="true" style={{ marginRight: 4, verticalAlign: '-2px' }} />
        {label}
      </button>
    );
  }

  if (state === 'loading') {
    return (
      <p className="kb-none">
        <Loader2 size={13} aria-hidden="true" style={{ marginRight: 4, verticalAlign: '-2px', animation: 'u-spin 0.7s linear infinite' }} />
        {loadingLabel}
      </p>
    );
  }

  if (state === 'notFound') {
    return <p className="kb-none">{notFoundMessage}</p>;
  }

  if (state === 'error' || !result) {
    return <p className="kb-none">Could not generate this: {error ?? 'unknown error'}.</p>;
  }

  return (
    <div className="chain__lineage">
      {renderMeta && <p className="chain__m" style={{ marginBottom: 4 }}>{renderMeta(result)}</p>}
      {result.narrativeStatus === 'ok' && result.narrative ? (
        <p>{result.narrative}</p>
      ) : (
        <p className="kb-none">{result.narrativeStatus === 'ok' ? 'No narrative available.' : STATUS_MESSAGE[result.narrativeStatus]}</p>
      )}
    </div>
  );
}
