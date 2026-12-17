import { useCallback, useEffect, useRef, useState } from 'react';
import { googleWorkspaceApi, type GwsConnection, type GwsService, type GwsState } from '../../../api/googleWorkspace';
import { useToast } from '../../Toast';
import { errorInfo, type ErrorInfo } from './helpers';

const POLL_MS = 3000;
export const GWS_LABEL: Record<GwsService, string> = { gmail: 'Gmail', calendar: 'Google Calendar' };
export interface GwsCallback { status: 'connected' | 'denied' | 'error'; reason?: string }
export type GwsCallbackProp = GwsCallback | null | undefined;

/** The scope object comes from the server; treat every field as possibly missing or the wrong type. */
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : []);
export function gwsScope(conn: GwsConnection | null | undefined): Record<string, unknown> {
  const s = conn?.scope; return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
}
export function gwsHasScope(service: GwsService, conn: GwsConnection | null | undefined): boolean {
  return strings(gwsScope(conn)[service === 'gmail' ? 'label_ids' : 'calendar_ids']).length > 0;
}
export function gwsScopeSummary(service: GwsService, conn: GwsConnection | null | undefined): string | null {
  if (!gwsHasScope(service, conn)) return null;
  const s = gwsScope(conn);
  const ids = strings(s[service === 'gmail' ? 'label_ids' : 'calendar_ids']);
  const map = s[service === 'gmail' ? 'label_names' : 'calendar_names'];
  const names = ids.map((id) => (map && typeof map === 'object' && typeof (map as Record<string, unknown>)[id] === 'string' ? (map as Record<string, string>)[id] : id));
  const list = names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ');
  const days = typeof s.days_back === 'number' ? s.days_back : null;
  return `${list}${days ? ` · last ${days} days` : ''}`;
}

/** Shared state for one Gmail / Calendar screen: load, poll while syncing, run actions with safe error handling. */
export function useGoogleWorkspace(service: GwsService, callback: GwsCallbackProp) {
  const { showToast } = useToast();
  const [state, setState] = useState<GwsState | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [cbNotice, setCbNotice] = useState<GwsCallback | null>(callback && callback.status !== 'connected' ? callback : null);
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try { const s = await googleWorkspaceApi.state(); setState(s); setError(null); if (s.ready) setMigration(false); }
    catch (e) { const info = errorInfo(e); if (info.code === 'migration_pending') setMigration(true); else setError(info); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (callback?.status === 'connected') showToast('success', `Signed in with Google. Next, choose what ${GWS_LABEL[service]} should read.`); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const conn: GwsConnection | null = state?.services?.[service] ?? null;
  const running = conn?.status === 'syncing' || conn?.last_sync_status === 'running';

  useEffect(() => {
    if (running) { wasRunning.current = true; const t = setInterval(() => void load(), POLL_MS); return () => clearInterval(t); }
    if (wasRunning.current && conn) {
      wasRunning.current = false;
      const ok = conn.last_sync_status === 'success' && conn.status !== 'error';
      showToast(ok ? 'success' : 'error', ok ? `${GWS_LABEL[service]} synced (${(conn.record_count ?? 0).toLocaleString()} items).` : (conn.last_sync_message ?? conn.status_message ?? `${GWS_LABEL[service]} sync did not finish.`));
    }
  }, [running, conn, load, showToast, service]);

  /** Runs an action; 409 migration_pending becomes the plain notice, not_configured re-reads state to show the key form. */
  const act = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setError(null);
    try { await fn(); }
    catch (e) {
      const info = errorInfo(e);
      if (info.code === 'migration_pending') setMigration(true);
      else { setError(info); if (info.code === 'not_configured') await load(); }
    } finally { setBusy(null); }
  }, [load]);

  const setConn = useCallback((c: GwsConnection) => setState((s) => (s ? { ...s, services: { ...s.services, [service]: c } } : s)), [service]);

  return { state, setState, error, migration, busy, act, load, conn, running, setConn, cbNotice, dismissCb: () => setCbNotice(null), showToast };
}
