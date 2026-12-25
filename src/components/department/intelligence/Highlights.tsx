import { Panel, Pill } from '../../intelligence/parts';
import type { DepartmentState, Tone } from '../../../api/departmentIntelligence';

/**
 * THE SHORT VERSION: the server's own sentences, one per line, each labelled so
 * a risk can be found without reading a paragraph. Falls back to the summary
 * where the server sends no narrative.
 */
const KIND: Record<DepartmentState['narrative'][number]['kind'], { label: string; tone: Tone }> = {
  risk: { label: 'Risk', tone: 'crit' },
  opportunity: { label: 'Opportunity', tone: 'good' },
  observation: { label: 'Fact', tone: 'neutral' },
  trend: { label: 'Compared', tone: 'neutral' },
};

/** Risks first: they are what the reader must not miss. */
const ORDER = ['risk', 'opportunity', 'observation', 'trend'];

export function Highlights({ state }: { state: DepartmentState }) {
  const lines = [...state.narrative].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));

  if (lines.length === 0) {
    return (
      <Panel>
        <p className="dv-summary">{state.summary}</p>
      </Panel>
    );
  }

  return (
    <Panel>
      <ul className="dv-lines">
        {lines.map((line) => (
          <li key={line.text}>
            <Pill tone={KIND[line.kind]?.tone}>{KIND[line.kind]?.label ?? line.kind}</Pill>
            <span>{line.text}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
