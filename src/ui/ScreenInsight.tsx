import { useEffect, useState } from 'react';
import { organizationIntelligenceApi } from '../api/organizationIntelligence';
import type { StateDimension } from '../api/organizationIntelligence';
import type { View } from '../App';
import './screenInsight.css';

/**
 * One line of intelligence below a module screen: how the organization scores on
 * the stage that screen belongs to, and what that score rests on.
 *
 * Every figure and sentence comes from /organization-intelligence/{tenant}/state.
 * Nothing is derived here, and a screen whose data cannot be read shows nothing
 * rather than an empty or zero reading.
 */

/** Screens that belong to a stage. Foundation, admin and settings screens show none:
 *  a page opens on its own header. */
const STAGE_OF: Partial<Record<View, string>> = {
  signals: 'perception', signalchain: 'perception', findings: 'perception',
  evidence: 'evidence',
  knowledgelibrary: 'knowledge', mentalmodels: 'knowledge', graph: 'knowledge',
  kasbaexplorer: 'capability',
  cases: 'decision', deliberation: 'decision', analytics: 'decision', decisionintel: 'decision',
  executions: 'execution', tasks: 'execution', esolibrary: 'execution',
  memory: 'learning',
};

export function ScreenInsight({ view, tenantId }: { view: View; tenantId?: string }) {
  const stage = STAGE_OF[view];
  const [found, setFound] = useState<{ tenantId: string; dimension: StateDimension } | null>(null);

  useEffect(() => {
    if (!stage || !tenantId) return undefined;
    let alive = true;
    setFound(null);
    Promise.resolve(organizationIntelligenceApi.getState(tenantId))
      .then((response) => {
        const dimension = response?.state?.dimensions?.find((d) => d.key === stage);
        if (alive && dimension) setFound({ tenantId, dimension });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [stage, tenantId]);

  // Never show one organization's reading while another is selected.
  if (!stage || !found || found.tenantId !== tenantId || found.dimension.key !== stage) return null;

  const { dimension } = found;
  const pct = dimension.score === null ? null : Math.round(dimension.score * 100);
  const tone = pct === null ? 'none' : pct >= 70 ? 'good' : pct >= 40 ? 'warn' : 'crit';
  const checks = dimension.factors ?? [];
  const measured = checks.filter((f) => f.value !== null);
  const word = { good: 'Strong', warn: 'Needs attention', crit: 'Weak', none: 'Not measured yet' }[tone];

  return (
    <section className="si" data-tone={tone} aria-label={`${dimension.label} intelligence`}>
      <div className="si__score" aria-hidden="true" style={{ ['--pct' as string]: pct ?? 0 }}>
        <span>{pct === null ? '–' : `${pct}%`}</span>
      </div>
      <div className="si__text">
        <p className="si__title">
          <b>{dimension.label}</b>
          <span className="si__word">{word}</span>
        </p>
        <p className="si__why">{dimension.blocking ?? dimension.why}</p>
        {checks.length > 0 && (
          <details>
            <summary>What is this based on? ({measured.length} of {checks.length} checks measured)</summary>
            <ul>
              {checks.map((f) => (
                <li key={f.key}>
                  <b>{f.value === null ? 'Not measured' : `${Math.round(f.value * 100)}%`}</b>
                  <span>{f.basis}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
