import { useState } from 'react';
import { Eye, EyeOff, Lock, Pencil, Plug, RefreshCw, Search, Trash2 } from 'lucide-react';
import { ApiError } from '../../../api/client';
import type { AnalyticsColumnMap, AnalyticsConnection } from '../../../api/analyticsConnectors';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';
import { ConfirmDialog, Field, Notice, Pill } from './parts';

export type AnalyticsCallback = { status: 'connected' | 'denied' | 'error'; reason?: string } | null;

/** Format Laravel 422 validation errors into a readable banner message. */
export function analyticsErrorInfo(e: unknown): ErrorInfo {
  const errors = (e instanceof ApiError ? (e.responseJson as { errors?: Record<string, string[]> } | null)?.errors : null) ?? null;
  if (errors && typeof errors === 'object') {
    const msg = Object.entries(errors)
      .map(([f, m]) => `${f.replace(/_/g, ' ')}: ${([] as string[]).concat(m).join(' ')}`)
      .join(' · ');
    if (msg) return { message: msg, hint: null, code: 'validation' };
  }
  return baseErrorInfo(e);
}

/** Write-only masked secret input with accessible show/hide toggle. */
export function SecretInput({
  label,
  hint,
  value,
  onChange,
  placeholder,
  multiline = false,
  ariaLabel,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  multiline?: boolean;
  ariaLabel?: string;
}) {
  const [show, setShow] = useState(false);

  return (
    <div className="dbc-field wide">
      <span>{label}</span>
      <div className="ac-secret">
        {multiline && show ? (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            aria-label={ariaLabel ?? label}
            spellCheck={false}
          />
        ) : (
          <input
            type={show ? 'text' : 'password'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            autoComplete="new-password"
            spellCheck={false}
            placeholder={placeholder}
            aria-label={ariaLabel ?? label}
          />
        )}
        <button
          type="button"
          className="dbc-btn"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Hide secret' : 'Show secret'}
          aria-pressed={show}
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
      {hint && <small>{hint}</small>}
    </div>
  );
}

/** Column mapper for Snowflake and BigQuery tables/views. */
export function WarehouseColumnMapper({
  columns,
  columnMap,
  watermark,
  onChangeMap,
  onChangeWatermark,
}: {
  columns: Array<{ name: string; data_type: string }>;
  columnMap: AnalyticsColumnMap;
  watermark: string;
  onChangeMap: (next: AnalyticsColumnMap) => void;
  onChangeWatermark: (next: string) => void;
}) {
  const setField = (key: keyof AnalyticsColumnMap, val: string) => {
    const next = { ...columnMap };
    if (val) next[key] = val;
    else delete next[key];
    onChangeMap(next);
  };

  const renderSelect = (label: string, key: keyof AnalyticsColumnMap, hint?: string) => (
    <Field label={label} hint={hint}>
      {columns.length > 0 ? (
        <select value={columnMap[key] ?? ''} onChange={(e) => setField(key, e.target.value)} aria-label={label}>
          <option value="">— Not mapped —</option>
          {columns.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name} ({c.data_type})
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          value={columnMap[key] ?? ''}
          onChange={(e) => setField(key, e.target.value)}
          placeholder="Column name"
          aria-label={label}
        />
      )}
    </Field>
  );

  return (
    <div className="ac-table-pick">
      <strong>Column mapping</strong>
      <small className="dbc-muted">Map a unique row id (`external_ref`) and entity/subject identifier (`subject_ref`). Numeric `measure` is optional.</small>
      <div className="ac-map-grid">
        {renderSelect('external_ref (required)', 'external_ref', 'Unique key per row for idempotent upserts.')}
        {renderSelect('subject_ref (required)', 'subject_ref', 'Entity or subject identifier.')}
        {renderSelect('measure (optional)', 'measure', 'Numeric metric value, if applicable.')}
        {renderSelect('evidence_timestamp (optional)', 'evidence_timestamp', 'Timestamp column for trend ordering.')}
        {renderSelect('owner (optional)', 'owner')}
        {renderSelect('category (optional)', 'category')}
        <Field label="Incremental watermark column (optional)" hint="Only rows with a greater value are read on subsequent syncs.">
          {columns.length > 0 ? (
            <select value={watermark} onChange={(e) => onChangeWatermark(e.target.value)} aria-label="Incremental watermark column">
              <option value="">— Full read (LIMIT 10,000) —</option>
              {columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={watermark}
              onChange={(e) => onChangeWatermark(e.target.value)}
              placeholder="updated_at"
              aria-label="Incremental watermark column"
            />
          )}
        </Field>
      </div>
    </div>
  );
}

/** Shared connection card + delete ConfirmDialog for analytics connectors. */
export function AnalyticsConnectionCard({
  conn,
  facts,
  busy,
  canSync,
  onTest,
  onDiscover,
  onSync,
  onEdit,
  onDelete,
  extraAction,
}: {
  conn: AnalyticsConnection;
  facts: Array<[string, string]>;
  busy: string | null;
  canSync: boolean;
  onTest: () => void;
  onDiscover?: () => void;
  onSync: () => void;
  onEdit: () => void;
  onDelete: () => void;
  extraAction?: React.ReactNode;
}) {
  const running = conn.status === 'syncing' || conn.last_sync_status === 'running';

  return (
    <article className="dbc-card">
      <div className="dbc-card-top">
        <div>
          <h3>{conn.name}</h3>
          <span className="dbc-mono">{conn.account_or_url}</span>
        </div>
        <Pill value={conn.status} />
      </div>

      <dl className="dbc-facts">
        {facts.map(([dt, dd]) => (
          <div key={dt}>
            <dt>{dt}</dt>
            <dd>{dd}</dd>
          </div>
        ))}
        <div>
          <dt>Records</dt>
          <dd>{conn.record_count.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Last sync</dt>
          <dd>{formatDate(conn.last_sync_at)}</dd>
        </div>
      </dl>

      <div aria-live="polite">
        {(conn.status_message || conn.last_sync_message) && (
          <Notice tone={conn.status === 'error' || conn.last_sync_status === 'failed' ? 'crit' : 'info'}>
            {conn.last_sync_message ?? conn.status_message}
          </Notice>
        )}
      </div>

      <div className="dbc-actions">
        {extraAction}
        <button type="button" className="dbc-btn" onClick={onTest} disabled={busy !== null}>
          <Plug size={14} />
          {busy === `test:${conn.id}` ? 'Testing…' : 'Test'}
        </button>
        {onDiscover && (
          <button type="button" className="dbc-btn" onClick={onDiscover} disabled={busy !== null}>
            <Search size={14} />
            {busy === `discover:${conn.id}` ? 'Inspecting…' : 'Discover'}
          </button>
        )}
        <button type="button" className="dbc-btn" data-variant="primary" onClick={onSync} disabled={busy !== null || running || !canSync}>
          <RefreshCw size={14} className={running ? 'gd-spin' : undefined} />
          {running ? 'Syncing…' : 'Sync now'}
        </button>
        <button type="button" className="dbc-btn" onClick={onEdit} disabled={busy !== null}>
          <Pencil size={14} />
          Edit
        </button>
        <button type="button" className="dbc-btn" data-variant="danger" onClick={onDelete} disabled={busy !== null}>
          <Trash2 size={14} />
          Delete
        </button>
      </div>
    </article>
  );
}

export function DeleteConfirm({
  target,
  busy,
  onConfirm,
  onCancel,
}: {
  target: AnalyticsConnection | null;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!target) return null;
  return (
    <ConfirmDialog
      title={`Delete "${target.name}"?`}
      body={
        <p>
          This removes the saved connection and its encrypted credentials. Previously imported records stay in Enterprise Brain.
        </p>
      }
      confirmLabel="Delete"
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

export function MigrationNotice() {
  return (
    <div className="dbc">
      <Notice tone="warn">
        <strong>One-time update needed</strong>
        <p>Analytics connectors need a database update. Ask an administrator to run the pending migrations.</p>
      </Notice>
    </div>
  );
}

export function SecurityFootNote({ text }: { text: string }) {
  return (
    <small className="gd-lock">
      <Lock size={12} aria-hidden /> {text}
    </small>
  );
}
