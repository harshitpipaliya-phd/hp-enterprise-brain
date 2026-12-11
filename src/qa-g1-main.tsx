import ReactDOM from 'react-dom/client';
import './theme.css';
import './dashboard.css';
import './ui/ui.css';
import './ui/layers.css';
import './shell/shell.css';
import './ui/refine.css';
import './ui/pageHeader.css';
import { ToastProvider } from './components/Toast';
import CommandCenter from './components/workspace/CommandCenter';
import DecisionAnalyticsPanel from './components/workspace/DecisionAnalyticsPanel';
import DecisionIntelligence from './components/workspace/DecisionIntelligence';
import OrganizationDetails from './components/organization/OrganizationDetails';
import EvidenceWorkspace from './components/workspace/EvidenceWorkspace';
import t7dec from '../tests/fixtures/tenant7-decisions.json';
import t7state from '../tests/fixtures/tenant7-state.json';
import t7gaps from '../tests/fixtures/tenant7-gaps.json';
import t7rec from '../tests/fixtures/tenant7-recommendations.json';
import t8dec from '../tests/fixtures/tenant8-decisions.json';
import t8state from '../tests/fixtures/tenant8-state.json';
import t8gaps from '../tests/fixtures/tenant8-gaps.json';
import t8rec from '../tests/fixtures/tenant8-recommendations.json';

const q = new URLSearchParams(location.search);
const screen = q.get('screen') ?? 'cc';
const theme = q.get('theme') ?? 'light';
const mode = q.get('state') ?? 'full'; // full | empty | error | loading
localStorage.setItem('hpbrain-theme-override', theme);
document.documentElement.setAttribute('data-theme', theme);
sessionStorage.setItem('accessToken', 'qa');

const T = '1000000';
const org: any = {
  id: T, tenantId: T, name: 'Sunrise International School', legalName: 'Sunrise International School Trust',
  orgCode: 'SIS', industry: 'education', country: 'IN', timezone: 'Asia/Kolkata', currency: 'INR', logo: null,
  email: 'office@sunrise.example', phone: '+91 22 5550 1234', website: 'https://sunrise.example', address: '12 Lake Road, Powai, Mumbai 400076',
  registrationNumber: 'MH/2009/00412', taxId: '27AAATS1234F1Z5', contactPerson: 'Meera Iyer', employeeCount: '201-500', workWeek: 'mon-sat',
  status: 'active', createdBy: 'system', createdDate: '2026-08-01T00:00:00Z', updatedDate: '2026-08-10T00:00:00Z',
  identityFields: ['name', 'legalName', 'orgCode', 'industry', 'registrationNumber', 'taxId', 'country'],
  profileFields: ['address', 'email', 'phone', 'website', 'contactPerson', 'employeeCount', 'workWeek', 'logo'],
};

const homeMetrics = {
  erp: { activePeople: 1001, activeDepartments: 12, departmentSource: 'hr', peopleWithoutDepartment: 4, departmentsWithoutManager: 2, peopleWithoutProfile: 0 },
  imported: { students: 7445, studentsInBothFiles: 6980, studentsSupported: true, records: 27000 },
  pipeline: { stage: 'signals_detected', blocker: 'Signals exist, but no case has been opened yet.', nextAction: 'Open cases for the real fired signals.',
    counts: { operationalRecords: 27000, signals: 15002, evidence: 375, cases: 0, hypotheses: 0, recommendations: 0, decisions: 0, executions: 0, outcomes: 0, learnings: 0 } },
  attention: [
    { id: 'a1', title: '4 staff without a department', description: 'People with no department sit outside every rollup this system produces.', severity: 'medium', link: 'people', metric: 4 },
    { id: 'a2', title: '2 departments without a manager', description: 'Nobody is accountable for these departments in the HR system.', severity: 'high', link: 'departments', metric: 2 },
    { id: 'a3', title: 'Fee defaulters list is 31 days old', description: 'The last fees import was a month ago.', severity: 'low', link: 'ingestion', metric: 31 },
  ],
  dataFreshness: { erp: 'live', brain: '2026-08-14 00:00:00' },
};
const depts = ['Administration', 'Academics', 'Finance & Fees', 'Transport', 'Admissions', 'Library', 'Sports', 'IT Support', 'Hostel', 'Examinations', 'Health Centre', 'Facilities'].map((n, i) => ({ id: `d${i + 1}`, name: n, status: 'active' }));
const structure = {
  departments: depts,
  peopleByDepartment: Object.fromEntries(depts.map((d, i) => [d.id, 3 + ((i * 37) % 90)])),
  heads: { d1: '501', d2: '502', d3: '503', d5: '505' },
};
const quality = { score: 88, totalPeople: 1001, totalDepartments: 12, issues: [
  { field: 'Date of birth', count: 42, severity: 'high' }, { field: 'Emergency contact', count: 118, severity: 'medium' }, { field: 'Middle name', count: 640, severity: 'low' } ] };
const audit = [
  { id: 'a1', action: 'organization_updated', actorName: 'Admin', createdDate: '2026-08-12T10:20:00Z' },
  { id: 'a2', action: 'import_committed', actorName: 'Meera Iyer', createdDate: '2026-08-11T08:05:00Z' },
  { id: 'a3', action: 'department_created', actorName: 'Admin', createdDate: '2026-08-02T16:40:00Z' },
];
const people = { people: [{ id: '501', displayName: 'Anil Kapoor' }, { id: '502', displayName: 'Radhika Menon' }, { id: '503', displayName: 'Suresh Pillai' }, { id: '505', displayName: 'Farah Khan' }] };
const sources = [
  { source_key: 'fees', display_name: 'Fees Data', source_type: 'csv', is_active: true },
  { source_key: 'attendance', display_name: 'Attendance Register', source_type: 'xls', is_active: true },
  { source_key: 'erp', display_name: 'Campus ERP (MariaDB)', source_type: 'database', is_active: true },
];

const dist = (rows: Array<[string, number]>) => { const t = rows.reduce((s, r) => s + r[1], 0); return rows.map(([name, records]) => ({ name, records, share: records / t })); };
const months = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08'];
const dim = (key: string, label: string, weight: number, score: number | null, band: string | null) => ({ key, label, weight, supported: score !== null, score, band, statement: score !== null ? `${label} is ${band}.` : `${label} cannot be measured yet.`, ...(score === null ? { reason: 'No completion status column was found.', nextStep: 'Connect a dataset with a status column.' } : {}) });
const dims = [dim('exec', 'Execution', 0.3, 74, 'Good'), dim('resp', 'Responsiveness', 0.25, 61, 'Fair'), dim('svc', 'Service quality', 0.25, 38, 'At risk'), dim('div', 'Diversity of work', 0.2, null, null)];
const scorecard = { tenantId: T, overall: 62, band: 'Fair', measuredDimensions: 3, unmeasuredDimensions: 1, coverageOfModel: 0.8, dimensions: dims.filter((d) => d.supported), unmeasured: dims.filter((d) => !d.supported),
  strengths: [{ dimension: 'Execution', score: 74, statement: 'Most work items reach a closed state.' }], risks: [{ dimension: 'Service quality', score: 38, severity: 'high', statement: 'One in four requests is repeated.' }],
  opportunities: [], recommendedFocus: { type: 'risk', dimension: 'Service quality', score: 38, why: 'Lowest measured dimension.' }, method: { overall: 'Weighted mean of measured dimensions.' } };
const tile = (value: number | null, label: string, detail: string, unit?: string) => ({ value, label, detail, unit });
const overview = {
  tenantId: T, dataVersion: 'v1', computedAt: '2026-08-14T05:00:00Z', computeMs: 840, stale: null, available: true, reason: null,
  headline: { records: tile(27000, 'Operational records', 'Across 5 datasets'), completion: tile(0.74, 'Completion rate', 'Of classified work', 'ratio'), turnaround: tile(18.5, 'Average turnaround', 'Hours to close', 'hours'), repeat: tile(0.24, 'Repeat rate', 'Subjects with 2+ requests', 'ratio'), cancel: tile(null, 'Cancellation rate', 'Not measurable') },
  scorecard,
  insights: [
    { key: 'i1', severity: 'high', weight: 9, title: 'Transport requests are repeating', whatHappened: '24% of transport subjects raised more than one request in the window.', whyItMatters: 'Repeat requests signal first-time fixes are not holding.', whatIsAtRisk: 'Parent satisfaction and staff time.', investigate: 'Review the 40 most repeated subjects.', improve: 'Add a closing checklist.' },
    { key: 'i2', severity: 'medium', weight: 5, title: 'Backlog is concentrated in Facilities', whatHappened: 'Facilities holds 61% of open work.', whyItMatters: null, whatIsAtRisk: null, investigate: null, improve: null },
  ],
  lifecycle: [
    { key: 'records', label: 'Records', count: 27000, state: 'flowing', message: '27,000 imported' }, { key: 'signals', label: 'Signals', count: 15002, state: 'flowing', message: 'Rules are firing' },
    { key: 'cases', label: 'Cases', count: 0, state: 'ready', message: 'Ready to open' }, { key: 'decisions', label: 'Decisions', count: 0, state: 'waiting', message: 'Waiting on cases' }, { key: 'outcomes', label: 'Outcomes', count: 0, state: 'dormant', message: 'Not started' } ],
  execution: { supported: true, reason: null, completed: 19800, inProgress: 2100, open: 3400, cancelled: 1700, backlog: 5500, classified: 27000, completionRate: 0.74, backlogRate: 0.2, cancellationRate: 0.06, contributingDatasets: ['fees', 'transport'] },
  service: { supported: true, reason: null, subjects: 7445, repeatedSubjects: 1790, repeatRate: 0.24, highestRepeatDataset: { dataset: 'transport', repeatRate: 0.31, subjects: 2100, repeated: 651 } },
  responsiveness: { supported: true, reason: null, measured: 22000, averageHours: 18.5, withinDayRate: 0.68, byDataset: [{ dataset: 'fees', measured: 12000, averageHours: 9.1, withinDayRate: 0.8 }] },
  rankings: { datasets: dist([['Fees', 12000], ['Attendance', 8200], ['Transport', 4100], ['Library', 1900], ['Health', 800]]), departments: dist([['Finance & Fees', 12000], ['Academics', 8200], ['Transport', 4100], ['Facilities', 2700]]), categories: dist([['Payment', 9000], ['Late arrival', 6000], ['Route change', 3100], ['Other', 8900]]), zones: dist([['North campus', 15000], ['South campus', 12000]]), concentration: { departments: { supported: true, index: 0.31, members: 4, topShare: 0.44, topMember: 'Finance & Fees', band: 'Moderate' } } },
  support: {},
  trend: { supported: true, reason: null, points: months.map((m, i) => ({ period: m, records: 2200 + ((i * 613) % 1700) })), momentum: { supported: true, change: 0.12, direction: 'rising' }, busiestMonth: { period: '2026-05', records: 3900 } },
  derivation: {},
};
const stage = (c: number) => ({ supported: true, reason: null, total: c });
const loop = {
  tenantId: T,
  signals: { supported: true, reason: null, total: 15002, open: 14100, resolved: 902, highSeverityOpen: 320, grounded: 375, ungrounded: 14627, underInvestigation: 0, resolutionRate: 0.06, groundedRate: 0.025, averageConfidence: 0.71, bySeverity: [{ name: 'high', label: 'High', count: 3200, share: 0.21 }, { name: 'medium', label: 'Medium', count: 7800, share: 0.52 }, { name: 'low', label: 'Low', count: 4002, share: 0.27 }], byClassification: [], byStatus: [], distinctRules: 14, signals: [], recent: [] },
  evidence: { ...stage(375), signalsCovered: 375, perSignalAverage: 1, averageConfidence: 0.74, newestAt: '2026-08-12T00:00:00Z', oldestAt: '2026-03-01T00:00:00Z', freshnessDays: 2, byType: [{ name: 'record', label: 'Record', count: 300, share: 0.8 }, { name: 'document', label: 'Document', count: 75, share: 0.2 }], bySource: [{ name: 'school_fee', label: 'School fee', count: 250, share: 0.67 }, { name: 'attendance', label: 'Attendance', count: 125, share: 0.33 }], byStatus: [] },
  cases: { ...stage(0) }, recommendations: { ...stage(0) }, decisions: { ...stage(0) }, executions: { ...stage(0) }, outcomes: { ...stage(0) }, learnings: { ...stage(0) },
  stages: [], derivation: {},
};
const srcs = ['school_fee', 'attendance', 'transport', 'library'];
const evidenceRows = Array.from({ length: 60 }, (_, i) => {
  const d = new Date(Date.now() - (i * 3.1 + 1) * 86400000);
  return { id: `ev${i + 1}`, signalId: i % 5 === 0 ? null : `sig${(i % 12) + 1}`, source: srcs[i % 4], evidenceType: i % 3 === 0 ? 'document' : 'record',
    content: i % 4 === 0 ? { note: 'Payment of INR 12,000 was recorded 14 days after the due date for the Term 2 instalment.' } : { observedAt: d.toISOString(), source: srcs[i % 4], student_ref: `S-${1000 + i}`, amount: 12000 + i * 10, status: 'overdue' },
    provenance: { ts: d.toISOString() }, confidence: [0.9, 0.72, 0.45, 0.6][i % 4], observedDate: d.toISOString(), createdDate: d.toISOString(), status: 'collected' };
});
const signalRows = Array.from({ length: 12 }, (_, i) => ({ id: `sig${i + 1}`, status: i % 3 ? 'open' : 'resolved', severity: ['high', 'medium', 'low'][i % 3], classification: 'risk', createdDate: new Date(Date.now() - i * 5 * 86400000).toISOString() }));
const profile = { totals: { operationalRecords: 27000, datasets: 5, loopRecords: 15377 }, loop: { signals: { rows: 15002, lastAt: '2026-08-12T00:00:00Z' }, evidence: { rows: 375, lastAt: '2026-08-12T00:00:00Z' }, decisions: { rows: 10, lastAt: null } },
  datasets: [{ dataset: 'fees', label: 'Fees', records: 12000 }, { dataset: 'attendance', label: 'Attendance', records: 8200 }, { dataset: 'transport', label: 'Transport', records: 4100 }] };

function route(url: string): unknown {
  const p = url.replace(/^https?:\/\/[^/]+\/api\/v1/, '');
  const full = mode !== 'empty';
  if (p.includes('/organization-intelligence/')) {
    const k = p.split('?')[0].split('/').pop();
    const b: any = full ? { state: t7state, decisions: t7dec, gaps: t7gaps, recommendations: t7rec, profile } : { state: t8state, decisions: t8dec, gaps: t8gaps, recommendations: t8rec, profile: { totals: { operationalRecords: 0, datasets: 0, loopRecords: 1499 }, loop: {}, datasets: [] } };
    return b[k!] ?? {};
  }
  if (p.includes('/home-metrics')) return homeMetrics;
  if (p.match(/\/operations\/[^/]+\/overview/)) return mode === 'empty' ? null : overview;
  if (p.match(/\/operations\/[^/]+\/loop/)) return mode === 'empty' ? { ...loop, evidence: { supported: false, reason: 'No evidence collected yet.', total: 0 }, signals: { supported: false, reason: 'No signals.', total: 0 } } : loop;
  if (p.includes('/capabilities/')) return [{ id: 'c1', name: 'Fee collection' }, { id: 'c2', name: 'Transport planning' }, { id: 'c3', name: 'Attendance tracking' }];
  if (p.includes('/structure')) return structure;
  if (p.includes('/data-quality')) return quality;
  if (p.includes('/audit')) return audit;
  if (p.includes('/ingestion/sources')) return sources;
  if (p.match(/\/evidence\/[^/]+(\?|$)/)) return mode === 'empty' ? [] : evidenceRows;
  if (p.match(/\/signals\/[^/]+(\?|$)/)) return mode === 'empty' ? [] : signalRows;
  if (p.includes('/people/')) return people;
  console.warn('qa unmocked ' + p);
  return {};
}
const realFetch = window.fetch.bind(window);
window.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  if (!url.includes('/api/v1')) return realFetch(input);
  if (mode === 'loading') return new Promise(() => {});
  if (mode === 'error') {
    return { ok: false, status: 500, statusText: 'Server Error', headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ message: 'The aggregate query timed out on the database.' }), json: async () => ({}) } as any;
  }
  const body = route(url);
  return { ok: true, status: 200, statusText: 'OK', headers: { get: () => 'application/json' }, text: async () => JSON.stringify(body), json: async () => body } as any;
}) as typeof fetch;

const noop = () => {};
const w = window.innerWidth;
function Screen() {
  switch (screen) {
    case 'cc': return <CommandCenter tenantId={T} organizationName={org.name} organization={org} userRole="tenant_admin" onNavigate={noop} onArchive={noop} onExploreInGraph={noop} onExploreModuleInGraph={noop} onOpenDepartment={noop} />;
    case 'da': return <DecisionAnalyticsPanel tenantId={T} />;
    case 'di': return <DecisionIntelligence tenantId={T} />;
    case 'od': return <OrganizationDetails organization={org} onEdit={noop} onArchive={noop} onBack={noop} onViewDepartments={noop} onViewPeople={noop} onViewCapabilities={noop} onViewSignals={noop} onViewWorkspace={noop} onViewAnalytics={noop} onViewExecutive={noop} onViewGraph={noop} onViewAgents={noop} onViewEvidence={noop} onViewCopilot={noop} onViewDecisionIntel={noop} onViewTasks={noop} onViewDeliberation={noop} />;
    default: return <EvidenceWorkspace tenantId={T} onNavigate={noop} onExploreModuleInGraph={noop} />;
  }
}
const compact = w < 1024;
ReactDOM.createRoot(document.getElementById('root')!).render(
  <ToastProvider>
    <div className={`s-shell${compact ? ' s-shell-compact' : ''}`}>
      {!compact && <div className="s-sidebar-slot" />}
      <div className="s-main"><main className="s-content" id="main-content"><div className="s-content-inner"><Screen /></div></main></div>
    </div>
  </ToastProvider>,
);
