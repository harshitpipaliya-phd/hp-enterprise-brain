import { useCallback, useEffect, useRef, useState } from 'react';
import { microsoftApi, type MsConnection, type MsService, type MsState } from '../../../api/microsoft';
import { useToast } from '../../Toast';
import { errorInfo, type ErrorInfo } from './helpers';

const POLL_MS = 3000;
export const SERVICE_LABEL: Record<MsService, string> = { sharepoint: 'SharePoint', outlook: 'Outlook', onedrive: 'OneDrive', teams: 'Teams' };
export type MsCallback = 'connected' | 'denied' | 'error' | null;

/** Animates a number up to its target (skipped under prefers-reduced-motion). */
export function useCountUp(target: number): number {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || from.current === target) { setV(target); from.current = target; return; }
    const start = performance.now(); const a = from.current; let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 900);
      setV(Math.round(a + (target - a) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

/** Shared state for one Microsoft connector screen: load, poll while syncing, run actions with safe error handling. */
export function useMicrosoft(service: MsService, callback: MsCallback) {
  const { showToast } = useToast();
  const [state, setState] = useState<MsState | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [cbNotice, setCbNotice] = useState<MsCallback>(callback === 'denied' || callback === 'error' ? callback : null);
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try { const s = await microsoftApi.state(); setState(s); setError(null); if (s.ready) setMigration(false); }
    catch (e) { const info = errorInfo(e); if (info.code === 'migration_pending') setMigration(true); else setError(info); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (callback === 'connected') showToast('success', `Signed in with Microsoft. Next, choose what ${SERVICE_LABEL[service]} should read.`); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const conn: MsConnection | null = state?.services?.[service] ?? null;
  const running = conn?.status === 'syncing' || conn?.last_sync_status === 'running';

  useEffect(() => {
    if (running) { wasRunning.current = true; const t = setInterval(() => void load(), POLL_MS); return () => clearInterval(t); }
    if (wasRunning.current && conn) {
      wasRunning.current = false;
      const ok = conn.last_sync_status === 'success' && conn.status !== 'error';
      showToast(ok ? 'success' : 'error', ok ? `${SERVICE_LABEL[service]} synced (${(conn.record_count ?? 0).toLocaleString()} items).` : (conn.last_sync_message ?? conn.status_message ?? `${SERVICE_LABEL[service]} sync did not finish.`));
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

  const setConn = useCallback((c: MsConnection) => setState((s) => (s ? { ...s, services: { ...s.services, [service]: c } } : s)), [service]);

  return { state, setState, error, setError, migration, busy, act, load, conn, running, setConn, cbNotice, dismissCb: () => setCbNotice(null), showToast };
}
