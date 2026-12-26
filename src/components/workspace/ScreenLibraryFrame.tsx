import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, LayoutGrid, PencilLine, Search } from 'lucide-react';
import { organizationIntelligenceApi, type LibraryItem, type ScreenLibrary } from '../../api/organizationIntelligence';
import { PageHeader, Spinner } from '../../ui';
import '../ai-stack/aiStack.css';
import './ScreenLibraryFrame.css';

const FIRST = 6;

function matches(item: LibraryItem, words: string): boolean {
  return [item.title, item.text, ...item.tags, ...item.lines, ...item.facts.map((f) => f.value)]
    .join(' ').toLowerCase().includes(words);
}

/** One row per item, with quotes doubled and formula starts defused for spreadsheets. */
function toCsv(sections: ScreenLibrary['sections']): string {
  const cell = (value: string) => `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
  const rows = sections.flatMap((s) => s.items.map((i) => [
    s.title, i.title, i.text, i.tags.join('; '), i.facts.map((f) => `${f.label}: ${f.value}`).join('; '), i.lines.join('; '),
  ]));
  return [['Section', 'Name', 'Description', 'Tags', 'Facts', 'Details'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

function download(name: string, sections: ScreenLibrary['sections']) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', toCsv(sections)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function Card({ item }: { item: LibraryItem }) {
  const [open, setOpen] = useState(false);
  const long = item.text.length > 150;

  return (
    <li className="slib-card">
      <h3>{item.title}</h3>
      {item.tags.length > 0 && <div className="slib-tags">{item.tags.map((t) => <span key={t}>{t}</span>)}</div>}
      {item.score !== null && item.max !== null && (
        <div className="slib-score">
          <span className="slib-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (item.score / item.max) * 100)}%` }} /></span>
          <b>{item.score} / {item.max}</b>
        </div>
      )}
      {item.text && <p className={open ? '' : 'slib-clamp'}>{item.text}</p>}
      {item.facts.length > 0 && (
        <dl>{item.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
      )}
      {open && item.lines.length > 0 && <ol>{item.lines.map((line, i) => <li key={i}>{line}</li>)}</ol>}
      {(item.lines.length > 0 || long) && (
        <button type="button" className="slib-link" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide details' : 'View details'}
        </button>
      )}
    </li>
  );
}

function Overview({ title, data, fileName }: { title: string; data: ScreenLibrary; fileName: string }) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const words = search.trim().toLowerCase();

  const sections = useMemo(() => data.sections
    .filter((s) => picked === null || s.key === picked)
    .map((s) => ({ ...s, items: words ? s.items.filter((i) => matches(i, words)) : s.items }))
    .filter((s) => s.items.length > 0), [data, picked, words]);

  return (
    <div className="slib">
      <PageHeader title={title} description={data.headline} />

      {data.stats.length > 0 && (
        <dl className="slib-stats">
          {data.stats.map((s) => <div key={s.label}><dd>{s.value.toLocaleString()}</dd><dt>{s.label}</dt></div>)}
        </dl>
      )}

      <div className="slib-tools">
        <label className="slib-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search this screen" aria-label="Search this screen" />
        </label>
        <button type="button" className="ais-top-btn" aria-label="Download list" title="Download list" onClick={() => download(fileName, sections)} disabled={sections.length === 0}>
          <Download size={14} aria-hidden="true" /><span>Download list</span>
        </button>
      </div>

      <div className="slib-chips" role="group" aria-label="Show">
        <button type="button" aria-pressed={picked === null} onClick={() => setPicked(null)}>Everything</button>
        {data.sections.map((s) => (
          <button type="button" key={s.key} aria-pressed={picked === s.key} onClick={() => setPicked(s.key)}>{s.title}</button>
        ))}
      </div>

      {sections.length === 0 && <p className="slib-none">Nothing matches “{search}”. Try a shorter word.</p>}

      {sections.map((s) => {
        const all = expanded[s.key] || picked === s.key || words !== '';
        const shown = all ? s.items : s.items.slice(0, FIRST);
        return (
          <section key={s.key} aria-label={s.title}>
            <header>
              <h2>{s.title}</h2>
              <p>{s.help}{s.total > s.items.length && !words ? ` Showing ${s.items.length} of ${s.total.toLocaleString()}.` : ''}</p>
            </header>
            <ul className="slib-grid">{shown.map((item) => <Card key={item.id} item={item} />)}</ul>
            {!words && picked !== s.key && s.items.length > FIRST && (
              <button type="button" className="slib-link slib-more" onClick={() => setExpanded((v) => ({ ...v, [s.key]: !v[s.key] }))}>
                {expanded[s.key] ? 'Show fewer' : `Show all ${s.items.length}`}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * Puts an overview of the organization's own records in front of a screen, with
 * the screen itself one button away for adding and managing. If the overview
 * cannot be loaded, the screen is shown as it was.
 */
export function ScreenLibraryFrame({
  screen, title, tenantId, startOnRecords = false, children,
}: {
  screen: 'kasba' | 'knowledge' | 'memory' | 'eso';
  title: string;
  tenantId: string;
  /** For a link that points at one record on the screen itself. */
  startOnRecords?: boolean;
  children: React.ReactNode;
}) {
  const [data, setData] = useState<ScreenLibrary | null>(null);
  const [failed, setFailed] = useState(false);
  const [records, setRecords] = useState(startOnRecords);
  const [topBar, setTopBar] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setTopBar(document.getElementById('s-header-module')); }, []);

  useEffect(() => {
    let alive = true;
    setData(null);
    setFailed(false);
    organizationIntelligenceApi.getLibrary(tenantId, screen)
      .then((r) => {
        if (!alive) return;
        if (Array.isArray(r?.sections)) setData(r);
        else setFailed(true);
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [tenantId, screen]);

  if (failed) return <>{children}</>;

  const toggle = (
    <div className="ais-top" role="group" aria-label={`${title} view`}>
      <button type="button" className="ais-top-btn" aria-label={records ? 'Overview' : 'Add and manage'} title={records ? 'Overview' : 'Add and manage'} onClick={() => setRecords((v) => !v)}>
        {records ? <LayoutGrid size={14} aria-hidden="true" /> : <PencilLine size={14} aria-hidden="true" />}
        <span>{records ? 'Overview' : 'Add & manage'}</span>
      </button>
    </div>
  );

  return (
    <div>
      {topBar ? createPortal(toggle, topBar) : toggle}
      {records ? children : data
        ? <Overview title={title} data={data} fileName={screen} />
        : <><PageHeader title={title} /><Spinner label={`Loading ${title}`} /></>}
    </div>
  );
}
