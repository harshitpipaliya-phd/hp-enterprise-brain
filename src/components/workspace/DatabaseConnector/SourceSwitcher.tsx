import { Database, FileUp } from 'lucide-react';
import { tilt } from './tilt';

export type IngestionMode = 'file' | 'database';

const OPTIONS: Array<{ id: IngestionMode; title: string; text: string; icon: typeof Database; chips: string[] }> = [
  { id: 'file', title: 'File upload', text: 'Drop a CSV, Excel, PDF or document and map its columns.', icon: FileUp, chips: ['CSV', 'Excel', 'PDF'] },
  { id: 'database', title: 'Database connector', text: 'Connect your own SQL database and import one organization, safely and read-only.', icon: Database, chips: ['MySQL', 'PostgreSQL', 'SQL Server'] },
];

/** Two large selectable source cards with a 3D tilt and an animated selection ring. */
export default function SourceSwitcher({ mode, onChange }: { mode: IngestionMode; onChange: (m: IngestionMode) => void }) {
  return (
    <div className="dbc-source" role="radiogroup" aria-label="Ingestion source">
      {OPTIONS.map((o, i) => {
        const Icon = o.icon;
        const active = mode === o.id;
        return (
          <button
            key={o.id} type="button" role="radio" aria-checked={active} data-active={active}
            className="dbc-source-card" style={{ ['--i' as string]: i }}
            onClick={() => onChange(o.id)} {...tilt}
          >
            <span className="dbc-source-glow" aria-hidden />
            <span className="dbc-source-icon" aria-hidden><Icon size={22} /></span>
            <span className="dbc-source-body">
              <strong>{o.title}</strong>
              <small>{o.text}</small>
              <span className="dbc-source-chips">{o.chips.map((c) => <em key={c}>{c}</em>)}</span>
            </span>
            <span className="dbc-source-check" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
