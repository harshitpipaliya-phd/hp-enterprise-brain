import { useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ErrorInfo } from './helpers';

const PILL_LABEL: Record<string, string> = {
  connected: 'Connected', untested: 'Untested', failed: 'Failed', credentials_invalid: 'Credentials invalid',
  unreachable: 'Unreachable', disconnected: 'Disconnected', none: 'No mapping', draft: 'Draft', approved: 'Approved',
  needs_review: 'Needs review', queued: 'Queued', running: 'Running', success: 'Success', partial: 'Partial', blocked: 'Blocked', reauthorize: 'Reconnect needed', syncing: 'Syncing', error: 'Error',
};
const PILL_TONE: Record<string, string> = {
  connected: 'good', approved: 'good', success: 'good', untested: 'neutral', none: 'neutral', draft: 'warn', needs_review: 'warn',
  partial: 'warn', queued: 'info', running: 'info', failed: 'crit', credentials_invalid: 'crit', unreachable: 'crit', blocked: 'crit', disconnected: 'neutral', reauthorize: 'warn', syncing: 'info', error: 'crit',
};

export function Pill({ value }: { value: string }) {
  return <span className="dbc-pill" data-tone={PILL_TONE[value] ?? 'neutral'}>{PILL_LABEL[value] ?? value}</span>;
}

export function ErrorBanner({ error }: { error: ErrorInfo | null }) {
  if (!error) return null;
  return (
    <div className="dbc-alert" data-tone="crit" role="alert">
      <AlertTriangle size={16} aria-hidden />
      <div><strong>{error.message}</strong>{error.hint && <p>{error.hint}</p>}</div>
    </div>
  );
}

export function Notice({ tone, children }: { tone: 'good' | 'warn' | 'crit' | 'info'; children: ReactNode }) {
  return <div className="dbc-alert" data-tone={tone} role={tone === 'crit' ? 'alert' : 'status'}><div>{children}</div></div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="dbc-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

/** Modal with focus moved in on open, restored on close, Escape to cancel, and Tab kept inside. */
export function ConfirmDialog({ title, body, confirmLabel, busy, onConfirm, onCancel }: {
  title: string; body: ReactNode; confirmLabel: string; busy?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus();
    return () => prev?.focus();
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onCancel();
    if (e.key === 'Tab') {
      const items = ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled)');
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  return (
    <div className="dbc-backdrop" onKeyDown={onKey}>
      <div className="dbc-dialog" role="alertdialog" aria-modal="true" aria-labelledby="dbc-dialog-title" ref={ref}>
        <h3 id="dbc-dialog-title">{title}</h3>
        <div>{body}</div>
        <div className="dbc-actions">
          <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="dbc-btn" data-variant="danger" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
