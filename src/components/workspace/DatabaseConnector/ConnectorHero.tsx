import { Plus, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';

/** Animated hero: database → organization filter → Brain intelligence. Pure SVG + CSS, no assets. */
export default function ConnectorHero({ orgName, orgId, onAdd, children }: { orgName?: string; orgId?: string; onAdd: () => void; children?: ReactNode }) {
  return (
    <section className="dbc-hero" aria-labelledby="dbc-hero-title">
      <div className="dbc-hero-copy">
        <span className="dbc-eyebrow"><ShieldCheck size={13} aria-hidden /> Read-only · Scoped · Approved by you</span>
        <h2 id="dbc-hero-title">Connect your database</h2>
        <p>Link your existing SQL database, choose exactly which organization&apos;s records belong here, preview them, and let the Brain turn them into intelligence. Nothing syncs until you approve.</p>
        <div className="dbc-hero-actions">
          <button className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={onAdd}><Plus size={15} />Add Connection</button>
          {orgName && <span className="dbc-org-chip"><i aria-hidden />Importing into <strong>{orgName}</strong>{orgId && <code>{orgId}</code>}</span>}
        </div>
        {children}
      </div>
      <svg className="dbc-hero-art" viewBox="0 0 420 220" role="img" aria-label="Your database flows through an organization filter into Brain intelligence">
        <defs>
          <linearGradient id="dbcCyl" x1="0" x2="1"><stop offset="0" stopColor="#8c6d2b" /><stop offset=".5" stopColor="#f0d58a" /><stop offset="1" stopColor="#8c6d2b" /></linearGradient>
          <linearGradient id="dbcTop" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#fff2c4" /><stop offset="1" stopColor="#d9b25a" /></linearGradient>
          <radialGradient id="dbcNode"><stop offset="0" stopColor="#fff2c4" /><stop offset="1" stopColor="#c99a3b" /></radialGradient>
          <filter id="dbcShadow" filterUnits="userSpaceOnUse" x="0" y="0" width="420" height="240"><feDropShadow dx="0" dy="10" stdDeviation="8" floodColor="#000" floodOpacity=".45" /></filter>
        </defs>
        <g className="dbc-flow">
          <path d="M120 110 C 165 110, 165 110, 205 110" />
          <path d="M235 110 C 280 70, 290 60, 330 58" />
          <path d="M235 110 C 285 110, 300 110, 340 112" />
          <path d="M235 110 C 280 150, 290 165, 330 168" />
        </g>
        <g className="dbc-float" filter="url(#dbcShadow)">
          <path d="M60 78 v64 c0 14 20 22 40 22 s40-8 40-22 V78 z" fill="url(#dbcCyl)" />
          <ellipse cx="100" cy="78" rx="40" ry="14" fill="url(#dbcTop)" />
          <path d="M60 104 c0 14 20 22 40 22 s40-8 40-22" fill="none" stroke="#6b5220" strokeOpacity=".5" />
          <path d="M60 126 c0 14 20 22 40 22 s40-8 40-22" fill="none" stroke="#6b5220" strokeOpacity=".5" />
        </g>
        <g className="dbc-shield" filter="url(#dbcShadow)">
          <path d="M220 80 l24 8 v22 c0 16-10 26-24 32 -14-6-24-16-24-32 V88 z" className="dbc-shield-body" stroke="#c99a3b" strokeWidth="2" />
          <path d="M209 112 l8 8 15-17" fill="none" stroke="#f0d58a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        {[[330, 58, 0], [340, 112, 1], [330, 168, 2]].map(([x, y, d]) => (
          <g key={`${x}-${y}`} className="dbc-node" style={{ ['--d' as string]: `${d}` }}>
            <circle cx={x} cy={y} r="18" fill="url(#dbcNode)" filter="url(#dbcShadow)" />
            <circle cx={x} cy={y} r="18" className="dbc-ring" />
          </g>
        ))}
        <g className="dbc-brain"><circle cx="388" cy="112" r="8" fill="#f0d58a" /><path d="M358 58 L388 112 M358 112 L388 112 M348 168 L388 112" /></g>
      </svg>
    </section>
  );
}
