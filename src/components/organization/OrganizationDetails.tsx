import { Fragment, useState, useEffect } from 'react';
import type { Organization } from '../../App';
import { API_BASE } from '../../api/client';
import { getAccessToken } from '../../utils/authTokens';
import './OrganizationDetails.css';

interface Props {
  organization: Organization;
  onEdit: () => void;
  onArchive: () => void;
  onBack: () => void;
  onViewDepartments?: () => void;
  onViewPeople?: () => void;
  onViewCapabilities?: () => void;
  onViewSignals?: () => void;
  onViewWorkspace?: () => void;
  onViewAnalytics?: () => void;
  onViewExecutive?: () => void;
  onViewGraph?: () => void;
  onViewAgents?: () => void;
  onViewEvidence?: () => void;
  onViewCopilot?: () => void;
  onViewDecisionIntel?: () => void;
  onViewTasks?: () => void;
  onViewDeliberation?: () => void;
}

type Tab = 'details' | 'structure' | 'quality' | 'audit';

export default function OrganizationDetails({ organization, onEdit, onArchive, onBack, onViewDepartments, onViewPeople, onViewCapabilities, onViewSignals, onViewWorkspace, onViewAnalytics, onViewExecutive, onViewGraph, onViewAgents, onViewEvidence, onViewCopilot, onViewDecisionIntel, onViewTasks, onViewDeliberation }: Props) {
  const [tab, setTab] = useState<Tab>('details');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [structure, setStructure] = useState<any>(null);
  const [structureLoading, setStructureLoading] = useState(false);
  const [structureError, setStructureError] = useState<string | null>(null);
  const [quality, setQuality] = useState<any>(null);
  const [qualityLoading, setQualityLoading] = useState(false);
  const [qualityError, setQualityError] = useState<string | null>(null);
  const [headNames, setHeadNames] = useState<Record<string, string>>({});

  useEffect(() => {
    setAuditLoading(true);
    setAuditError(null);
    const token = getAccessToken();
    fetch(`${API_BASE}/organizations/${organization.tenantId}/${organization.id}/audit`, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    })
      .then((r) => { if (!r.ok) throw new Error('Failed to load audit log'); return r.json(); })
      .then((rows) => { if (!Array.isArray(rows)) throw new Error('Audit log is unavailable'); setAuditLogs(rows); })
      .catch((e: any) => setAuditError(e.message))
      .finally(() => setAuditLoading(false));
  }, [organization.tenantId, organization.id]);

  useEffect(() => {
    if (tab !== 'structure') return;
    setStructureLoading(true);
    setStructureError(null);
    const token = getAccessToken();
    fetch(`${API_BASE}/organizations/${organization.tenantId}/${organization.id}/structure`, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    })
      .then((r) => { if (!r.ok) throw new Error('Failed to load structure'); return r.json(); })
      .then(setStructure)
      .catch((e: any) => setStructureError(e.message))
      .finally(() => setStructureLoading(false));
  }, [tab, organization.tenantId, organization.id]);

  /*
    HEADS AS NAMES, NOT AS FOREIGN KEYS.

    `structure.heads` maps a department to the id of the person who leads it, and
    that is what it should carry. Rendering it directly prints a raw id under the
    "Manager" column — "5208" — which is the same defect the Departments screen
    already fixed by resolving heads against the roster. So the roster is loaded
    once for this screen and the ids are turned into names here, falling back to
    an em dash for a department whose head is not on the roster (an archived
    person, or a head belonging to another organization, which must not be shown).
  */
  useEffect(() => {
    if (tab !== 'structure') return;

    const heads = Object.values(structure?.heads ?? {}).filter(
      (id): id is string => typeof id === 'string' && id !== '',
    );

    if (heads.length === 0) {
      setHeadNames({});
      return;
    }

    let cancelled = false;
    const token = getAccessToken();

    fetch(`${API_BASE}/people/${organization.tenantId}?perPage=200`, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    })
      .then((r) => { if (!r.ok) throw new Error('Failed to load people'); return r.json(); })
      .then((page: any) => {
        if (cancelled) return;
        const rows = Array.isArray(page) ? page : Array.isArray(page?.people) ? page.people : [];
        const next: Record<string, string> = {};
        for (const person of rows) {
          const id = String(person?.id ?? '');
          if (id === '') continue;
          const name = String(person?.displayName ?? '').trim()
            || `${String(person?.firstName ?? '').trim()} ${String(person?.lastName ?? '').trim()}`.trim();
          if (name) next[id] = name;
        }
        setHeadNames(next);
      })
      .catch(() => { if (!cancelled) setHeadNames({}); });

    return () => { cancelled = true; };
  }, [tab, structure, organization.tenantId]);

  useEffect(() => {
    if (tab !== 'quality') return;
    setQualityLoading(true);
    setQualityError(null);
    const token = getAccessToken();
    fetch(`${API_BASE}/organizations/${organization.tenantId}/${organization.id}/data-quality`, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    })
      .then((r) => { if (!r.ok) throw new Error('Failed to load data quality'); return r.json(); })
      .then(setQuality)
      .catch((e: any) => setQualityError(e.message))
      .finally(() => setQualityLoading(false));
  }, [tab, organization.tenantId, organization.id]);

  const fields = [
    ['Name', organization.name],
    ['Legal Name', organization.legalName],
    ['Org Code', organization.orgCode],
    ['Industry', organization.industry],
    ['Country', organization.country],
    ['Timezone', organization.timezone],
    ['Currency', organization.currency],
    ['Logo', organization.logo],
    ['Status', organization.status],
    ['Created By', organization.createdBy],
    ['Created Date', new Date(organization.createdDate).toLocaleString()],
    ['Updated Date', new Date(organization.updatedDate).toLocaleString()],
  ];

  const tabs: { key: Tab; label: string }[] = [
    { key: 'details', label: 'Details' },
    { key: 'structure', label: 'Structure' },
    { key: 'quality', label: 'Data Completeness' },
    { key: 'audit', label: 'Audit' },
  ];

  return (
    <div className="org-details">
      <button onClick={onBack}>← Back</button>
      <h2>{organization.name}</h2>

      <nav className="org-details__tabs" aria-label="Organization details sections">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={tab === t.key}
            onClick={() => setTab(t.key)}
            className="org-details__tab"
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'details' && (
        <>
          <dl className="org-details__fields">
            {fields.map(([label, value]) => (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd>{value ?? '—'}</dd>
              </Fragment>
            ))}
          </dl>
          <div className="org-details__actions" aria-label="Organization actions">
            <button onClick={onEdit}>Edit</button>
            <button onClick={onArchive} style={{ marginLeft: 8 }}>Archive</button>
            {onViewDepartments && <button onClick={onViewDepartments} style={{ marginLeft: 8 }}>View Departments</button>}
            {onViewPeople && <button onClick={onViewPeople} style={{ marginLeft: 8 }}>View People</button>}
            {onViewCapabilities && <button onClick={onViewCapabilities} style={{ marginLeft: 8 }}>View Capabilities</button>}
            {onViewSignals && <button onClick={onViewSignals} style={{ marginLeft: 8 }}>View Signals</button>}
            {onViewWorkspace && <button onClick={onViewWorkspace} style={{ marginLeft: 8, fontWeight: 'bold' }}>Intelligence Workspace</button>}
            {onViewAnalytics && <button onClick={onViewAnalytics} style={{ marginLeft: 8 }}>Decision Analytics</button>}
            {onViewExecutive && <button onClick={onViewExecutive} style={{ marginLeft: 8, fontWeight: 'bold' }}>Executive Dashboard</button>}
            {onViewGraph && <button onClick={onViewGraph} style={{ marginLeft: 8 }}>Graph Explorer</button>}
            {onViewAgents && <button onClick={onViewAgents} style={{ marginLeft: 8 }}>Agent Monitor</button>}
            {onViewEvidence && <button onClick={onViewEvidence} style={{ marginLeft: 8 }}>Evidence</button>}
            {onViewCopilot && <button onClick={onViewCopilot} style={{ marginLeft: 8, fontWeight: 'bold' }}>Copilot</button>}
            {onViewDecisionIntel && <button onClick={onViewDecisionIntel} style={{ marginLeft: 8 }}>Decision Intelligence</button>}
            {onViewTasks && <button onClick={onViewTasks} style={{ marginLeft: 8 }}>Task Orchestrator</button>}
            {onViewDeliberation && <button onClick={onViewDeliberation} style={{ marginLeft: 8, fontWeight: 'bold' }}>Deliberation</button>}
          </div>
        </>
      )}

      {tab === 'structure' && (
        <div className="org-details__panel">
          <h3>Organization Structure</h3>
          {structureLoading ? <p>Loading structure…</p>
            : structureError ? <p style={{ color: 'var(--status-crit)' }}>Error: {structureError}</p>
            : structure ? (
              <>
                <div style={{ marginBottom: 16 }}>
                  <strong>{structure.departments ? `${structure.departments.length} departments` : 'Departments not available'}</strong>
                </div>
                {!structure.departments || structure.departments.length === 0 ? (
                  <p>{structure.departments ? 'No records yet' : 'Not available'}</p>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left', borderBottom: '1px solid var(--border-default)', padding: 8 }}>Department</th>
                        <th style={{ textAlign: 'left', borderBottom: '1px solid var(--border-default)', padding: 8 }}>People</th>
                        <th style={{ textAlign: 'left', borderBottom: '1px solid var(--border-default)', padding: 8 }}>Manager</th>
                      </tr>
                    </thead>
                    <tbody>
                      {structure.departments.map((d: any) => (
                        <tr key={d.id}>
                          <td style={{ padding: 8 }}>{d.name}</td>
                          <td style={{ padding: 8 }}>{structure.peopleByDepartment?.[d.id] ?? '—'}</td>
                          <td style={{ padding: 8 }}>{structure.heads?.[d.id] ? (headNames[String(structure.heads[d.id])] ?? '—') : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            ) : (
              <p>No structure data.</p>
            )}
        </div>
      )}

      {tab === 'quality' && (
        <div className="org-details__panel">
          <h3>Data Completeness</h3>
          {qualityLoading ? <p>Loading data quality…</p>
            : qualityError ? <p style={{ color: 'var(--status-crit)' }}>Error: {qualityError}</p>
            : quality ? (
              <>
                <div style={{ marginBottom: 16 }}>
                  <strong>Score: {quality.score}%</strong>
                </div>
                <div style={{ marginBottom: 16 }}>
                  <span>{quality.totalPeople} people · {quality.totalDepartments} departments</span>
                </div>
                {quality.issues == null ? <p className="org-details__empty">Issue details are not available.</p> : quality.issues.length === 0 ? (
                  <p style={{ color: 'var(--status-good)' }}>No data quality issues found.</p>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left', borderBottom: '1px solid var(--border-default)', padding: 8 }}>Field</th>
                        <th style={{ textAlign: 'left', borderBottom: '1px solid var(--border-default)', padding: 8 }}>Count</th>
                        <th style={{ textAlign: 'left', borderBottom: '1px solid var(--border-default)', padding: 8 }}>Severity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quality.issues.map((issue: any, i: number) => (
                        <tr key={i}>
                          <td style={{ padding: 8 }}>{issue.field}</td>
                          <td style={{ padding: 8 }}>{issue.count}</td>
                          <td style={{ padding: 8 }}>
                            <span className={`eb-badge eb-badge-${issue.severity === 'high' ? 'danger' : issue.severity === 'medium' ? 'warning' : 'info'}`}>
                              {issue.severity}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            ) : (
              <p>No quality data.</p>
            )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="org-details__panel">
          <h3>Audit Log</h3>
          {auditLoading ? <p>Loading audit log…</p>
            : auditError ? <p style={{ color: 'var(--status-crit)' }}>Error loading audit log: {auditError}</p>
            : auditLogs.length === 0 ? <p>No audit logs.</p> : (
            <ul>
              {auditLogs.map((log: any) => (
                <li key={log.id}>
                  {log.action} by {log.actorName ?? log.actorId ?? 'unknown'} on{' '}
                  {new Date(log.createdAt ?? log.createdDate).toLocaleString()}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
