import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { organizationIntelligenceApi } from '../../api/organizationIntelligence';
import type { Story } from '../../api/organizationIntelligence';
import type { View } from '../../App';
import './StoryCards.css';

/** How many cards show before the reader asks for the rest. */
const FIRST = 6;

const OPEN_LABEL: Record<Story['view'], string> = {
  signals: 'Open signals', people: 'Open people', departments: 'Open departments', deliberation: 'Open investigation',
};

/**
 * What needs attention, one card per finding, in plain words.
 *
 * The server writes every sentence from this organization's own rows. This
 * renders them; an unreadable or empty answer renders nothing.
 */
export default function StoryCards({ tenantId, onNavigate }: { tenantId: string; onNavigate: (view: View) => void }) {
  const [loaded, setLoaded] = useState<{ tenantId: string; stories: Story[] } | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoaded(null);
    setAll(false);
    Promise.resolve(organizationIntelligenceApi.getStories(tenantId))
      .then((r) => { if (alive && Array.isArray(r?.stories)) setLoaded({ tenantId, stories: r.stories }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [tenantId]);

  if (!loaded || loaded.tenantId !== tenantId || loaded.stories.length === 0) return null;

  const { stories } = loaded;
  const shown = all ? stories : stories.slice(0, FIRST);

  return (
    <section className="sty" aria-labelledby="sty-title">
      <h2 id="sty-title">What needs your attention</h2>
      <ul className="sty__grid">
        {shown.map((s) => (
          <li key={s.id} className="sty__card" data-level={s.level}>
            <h3>{s.title}</h3>
            <p className="sty__tags">
              <span className="sty__level">{s.level} priority</span>
              {s.sample && <span className="sty__sample">Sample data</span>}
            </p>
            {s.facts.length > 0 && (
              <dl>
                {s.facts.map((f) => (
                  <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>
                ))}
              </dl>
            )}
            <p>{s.story}</p>
            {s.reason && <p><b>{s.reasonRecorded ? 'Likely reason: ' : 'Check this: '}</b>{s.reason}</p>}
            {s.action && <p><b>What to do: </b>{s.action}</p>}
            <button type="button" className="sty__open" onClick={() => onNavigate(s.view)}>
              {OPEN_LABEL[s.view] ?? 'Open'} <ArrowRight size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {stories.length > FIRST && (
        <button type="button" className="u-btn u-btn-secondary sty__all" onClick={() => setAll((v) => !v)}>
          {all ? 'Show fewer' : `Show all ${stories.length}`}
        </button>
      )}
    </section>
  );
}
