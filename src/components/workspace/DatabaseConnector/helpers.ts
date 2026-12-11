import { ApiError } from '../../../api/client';
import type { Issue, Mapping, SchemaTable, TableMapping, TableScope, UserRelationship } from '../../../api/dbConnector';

export const DOMAINS = ['generic', 'students', 'teachers', 'staff', 'attendance', 'fees', 'academic', 'departments', 'hr', 'operations'] as const;
export const FIELD_KEYS = ['subject', 'measure', 'state', 'category', 'timestamp', 'owner', 'quantity'] as const;
export const SUBJECT_MEASURE_DOMAINS = ['academic', 'fees'];

const HINTS: Record<string, string> = {
  host_private: 'This host is on a private network. Ask your administrator to allowlist the network for this connector.',
  host_blocked: 'This host is blocked. Ask your administrator to allowlist the network for this connector.',
  auth_failed: 'The database rejected the login. Edit the connection and rotate the credentials.',
  schema_changed: 'The source schema changed. Refresh the schema, review the mapping and approve it again.',
  schema_not_discovered: 'Discover the schema first, then continue.',
  unscoped_table: 'Give every enabled table an organization scope in step 5.',
  mapping_not_approved: 'Approve the mapping before syncing.',
  mapping_hash_mismatch: 'The mapping changed after the preview. Preview again, then approve.',
};

export interface ErrorInfo { message: string; hint: string | null; code: string | null }

/** Plain message from the API plus an actionable hint for known codes. Never includes request bodies. */
export function errorInfo(e: unknown): ErrorInfo {
  const body = (e instanceof ApiError ? e.responseJson : null) as { error?: string; message?: string } | null;
  const code = body?.error ?? null;
  const message = body?.message || (e as { message?: string })?.message || 'Something went wrong.';
  return { message, code, hint: code ? HINTS[code] ?? null : null };
}

export function emptyMapping(): Mapping {
  return { mode: 'multi_tenant', single_tenant_confirmed: false, tables: {}, relationships: [] };
}

/** Strip any extra keys (e.g. camelCase aliases) so only the contract is PUT. */
export function cleanMapping(m: Mapping): Mapping {
  const tables: Mapping['tables'] = {};
  for (const [name, t] of Object.entries(m.tables)) {
    const scope = t.scope ? pickScope(t.scope) : undefined;
    tables[name] = {
      enabled: !!t.enabled, domain: t.domain, key_columns: [...(t.key_columns ?? [])], columns: [...(t.columns ?? [])],
      fields: { ...(t.fields ?? {}) }, watermark_column: t.watermark_column ?? null, ...(scope ? { scope } : {}),
    };
  }
  const out: Mapping = {
    mode: m.mode, single_tenant_confirmed: !!m.single_tenant_confirmed, tables,
    relationships: (m.relationships ?? []).map((r) => ({ child_table: r.child_table, child_columns: r.child_columns, parent_table: r.parent_table, parent_columns: r.parent_columns, confirmed: !!r.confirmed })),
  };
  if (m.mode === 'multi_tenant' && m.source_organization) out.source_organization = { ...m.source_organization, value: String(m.source_organization.value) };
  return out;
}

function pickScope(s: TableScope): TableScope {
  const out: TableScope = { type: s.type };
  if (s.type === 'column') {
    out.column = s.column;
    if (s.value) { out.value = s.value; out.value_confirmed = !!s.value_confirmed; }
  } else if (s.type === 'parent') {
    out.parent_table = s.parent_table; out.child_columns = s.child_columns; out.parent_columns = s.parent_columns;
  } else if (s.type === 'reference') {
    out.approved = !!s.approved; out.note = s.note ?? '';
  }
  return out;
}

export function defaultTableMapping(t: SchemaTable): TableMapping {
  const sensitive = new Set(t.sensitive_columns);
  return { enabled: true, domain: 'generic', key_columns: [], columns: t.columns.map((c) => c.name).filter((n) => !sensitive.has(n)), fields: {}, watermark_column: null };
}

const same = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Relationships usable for parent scope: real FKs plus confirmed user relationships. */
export function relationshipsFor(child: string, tables: SchemaTable[], user: UserRelationship[]) {
  const out: { key: string; label: string; parent_table: string; child_columns: string[]; parent_columns: string[]; source: 'foreign key' | 'confirmed' }[] = [];
  tables.find((t) => t.name === child)?.foreign_keys.forEach((fk) => out.push({ key: `fk:${fk.name}`, label: `${fk.columns.join(', ')} → ${fk.ref_table}.${fk.ref_columns.join(', ')}`, parent_table: fk.ref_table, child_columns: fk.columns, parent_columns: fk.ref_columns, source: 'foreign key' }));
  user.filter((r) => r.child_table === child && r.confirmed).forEach((r, i) => out.push({ key: `user:${i}`, label: `${r.child_columns.join(', ')} → ${r.parent_table}.${r.parent_columns.join(', ')}`, parent_table: r.parent_table, child_columns: r.child_columns, parent_columns: r.parent_columns, source: 'confirmed' }));
  return out;
}

/** Client-side mirror of the server's scope rules; the server remains the authority. Returns null when fine. */
export function scopeIssue(name: string, t: TableMapping, m: Mapping, tables: SchemaTable[]): string | null {
  const s = t.scope;
  if (!s) return 'Needs scope';
  const orgValue = m.source_organization?.value ?? '';
  if (s.type === 'column') {
    if (!s.column) return 'Choose the organization column';
    if (s.value !== undefined && s.value !== '' && s.value !== orgValue && !s.value_confirmed) return 'Confirm the different identifier';
    if (m.mode === 'multi_tenant' && !(s.value || orgValue)) return 'Empty filter value';
  } else if (s.type === 'parent') {
    if (!s.parent_table || !s.child_columns?.length) return 'Choose a relationship';
    const p = m.tables[s.parent_table];
    if (!p?.enabled || p.scope?.type !== 'column') return `Parent ${s.parent_table} must be enabled and column-scoped`;
    const ok = relationshipsFor(name, tables, m.relationships).some((r) => r.parent_table === s.parent_table && same(r.child_columns, s.child_columns) && same(r.parent_columns, s.parent_columns));
    if (!ok) return 'Relationship is not a foreign key or confirmed';
  } else if (s.type === 'reference') {
    if (!s.approved) return 'Approve this reference table';
  } else if (s.type === 'single_tenant') {
    if (m.mode !== 'single_tenant' || !m.single_tenant_confirmed) return 'Requires single-tenant mode';
  }
  return null;
}

export function tableKeyIssue(t: TableMapping, schema?: SchemaTable): string | null {
  if (!schema) return null;
  if (!schema.primary_key.length && !t.key_columns.length) return 'Needs a primary key or key columns';
  if (SUBJECT_MEASURE_DOMAINS.includes(t.domain) && (!t.fields.subject || !t.fields.measure)) return 'Needs subject and measure columns';
  if (!t.columns.length) return 'Select at least one column';
  return null;
}

export const enabledTables = (m: Mapping) => Object.entries(m.tables).filter(([, t]) => t.enabled);

export function groupIssues(issues: Issue[]): Record<string, Issue[]> {
  const g: Record<string, Issue[]> = {};
  issues.forEach((i) => { (g[i.table || 'General'] ??= []).push(i); });
  return g;
}

export function humanizeCode(code: string): string {
  return code.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return '—';
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}
