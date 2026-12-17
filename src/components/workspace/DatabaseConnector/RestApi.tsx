import { useCallback, useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, Globe, Pencil, Plug, Plus, RefreshCw, RotateCw, Save, Trash2, Webhook } from 'lucide-react';
import { restConnectorApi } from '../../../api/restConnector';
import type { RestAuthType, RestConnection, RestConnectionInput, RestPaginationType, RestTestResult, WebhookSecret } from '../../../api/restConnector';
import { useToast } from '../../Toast';
import { ConfirmDialog, ErrorBanner, Field, Notice, Pill } from './parts';
import { ApiError } from '../../../api/client';
import { errorInfo as baseErrorInfo, formatDate, type ErrorInfo } from './helpers';

/** Laravel validation answers 422 {errors: {field: [msg]}}: show every field's message, not the generic summary. */
function errorInfo(e: unknown): ErrorInfo {
  const errors = (e instanceof ApiError ? (e.responseJson as { errors?: Record<string, string[]> } | null)?.errors : null) ?? null;
  if (errors && typeof errors === 'object') {
    const msg = Object.entries(errors).map(([f, m]) => `${f.replace(/_/g, ' ')}: ${[].concat(m as never).join(' ')}`).join(' · ');
    if (msg) return { message: msg, hint: null, code: 'validation' };
  }
  return baseErrorInfo(e);
}
import './DatabaseConnector.css';
import './RestApi.css';

const AUTH_LABEL: Record<RestAuthType, string> = { none: 'No authentication', bearer: 'Bearer token', api_key_header: 'API key in a header', basic: 'Basic (username:password)' };

/** One-time webhook reveal: URL + secret shown right after create / enable / rotate, never again. */
function WebhookReveal({ hook, onDone }: { hook: WebhookSecret; onDone: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (label: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(null), 1500); } catch { /* clipboard unavailable: the value is selectable */ }
  };
  return (
    <div className="rest-reveal" role="status" aria-label="Webhook secret">
      <Notice tone="warn"><strong>Copy the signing secret now.</strong> It is stored encrypted and will not be shown again. If you lose it, rotate it.</Notice>
      <div className="rest-copy"><span>Webhook URL</span><code>{hook.url}</code><button type="button" className="dbc-btn" onClick={() => void copy('url', hook.url)}><Copy size={13} />{copied === 'url' ? 'Copied' : 'Copy'}</button></div>
      <div className="rest-copy"><span>Signing secret</span><code>{hook.secret}</code><button type="button" className="dbc-btn" onClick={() => void copy('secret', hook.secret)}><Copy size={13} />{copied === 'secret' ? 'Copied' : 'Copy'}</button></div>
      <button type="button" className="dbc-btn" onClick={onDone}>I have saved the secret</button>
    </div>
  );
}

function SigningHelp() {
  return (
    <details className="rest-help">
      <summary>How to sign a delivery</summary>
      <p>Send <code>POST</code> with a JSON object (or an array of objects, up to 1,000, body up to 1 MB) and two headers:</p>
      <ul>
        <li><code>X-EB-Timestamp</code>: current Unix time in seconds. Deliveries more than 5 minutes old (or in the future) are rejected.</li>
        <li><code>X-EB-Signature</code>: <code>sha256=</code> followed by the hex HMAC-SHA256 of <code>{'<timestamp>.<raw body>'}</code> using the signing secret.</li>
      </ul>
      <p>Records go through the same field mapping as syncs and are stored by their id field, so a repeated delivery never duplicates.</p>
    </details>
  );
}

interface FormProps { connection: RestConnection | null; onSaved: (c: RestConnection, hook?: WebhookSecret) => void; onCancel: () => void }

/** Add / edit. Testing saves the connection settings first (the server makes the request, never the browser). */
function RestForm({ connection, onSaved, onCancel }: FormProps) {
  const [saved, setSaved] = useState<RestConnection | null>(connection);
  const [name, setName] = useState(connection?.name ?? '');
  const [baseUrl, setBaseUrl] = useState(connection?.base_url ?? 'https://');
  const [authType, setAuthType] = useState<RestAuthType>(connection?.auth_type ?? 'none');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [headerName, setHeaderName] = useState(connection?.auth_header_name ?? '');
  const [path, setPath] = useState(connection?.request_path ?? '/');
  const [recordsPath, setRecordsPath] = useState(connection?.records_path ?? '');
  const [idField, setIdField] = useState(connection?.id_field ?? 'id');
  const [updatedField, setUpdatedField] = useState(connection?.updated_field ?? '');
  const [sinceParam, setSinceParam] = useState(connection?.since_param ?? '');
  const [pType, setPType] = useState<RestPaginationType>(connection?.pagination_type ?? 'none');
  const [pParams, setPParams] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(connection?.pagination_params ?? {}).map(([k, v]) => [k, String(v)])));
  const [fieldMap, setFieldMap] = useState<Record<string, string>>(connection?.field_map ?? {});
  const [test, setTest] = useState<RestTestResult | null>(null);
  const [busy, setBusy] = useState<'test' | 'save' | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);

  const pp = (): RestConnectionInput['pagination_params'] => {
    const out: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(pParams)) { if (v.trim() !== '') out[k] = k === 'page_size' || k === 'start' ? Number(v) : v.trim(); }
    return out;
  };
  const input = (): RestConnectionInput => ({
    name: name.trim(), base_url: baseUrl.trim(), auth_type: authType, ...(authType !== 'none' && secret ? { auth_secret: secret } : {}),
    ...(authType === 'api_key_header' ? { auth_header_name: headerName.trim() } : {}),
    request_path: path.trim() || '/', records_path: recordsPath.trim(), id_field: idField.trim(), updated_field: updatedField.trim(),
    since_param: updatedField.trim() ? sinceParam.trim() : '', pagination_type: pType, pagination_params: pp(), field_map: fieldMap,
    webhook_enabled: saved?.webhook_enabled ?? false,
  });

  const persist = async (): Promise<RestConnection> => {
    const r = saved ? await restConnectorApi.update(saved.id, input()) : await restConnectorApi.create(input());
    setSaved(r.connection); setSecret('');
    return r.connection;
  };

  const runTest = async () => {
    setBusy('test'); setError(null); setTest(null);
    try {
      const c = await persist();
      const r = await restConnectorApi.test(c.id);
      setTest(r);
      if (r.ok && Object.keys(fieldMap).length === 0) setFieldMap(Object.fromEntries(r.detected_fields.slice(0, 40).filter((f) => /^[A-Za-z][A-Za-z0-9_]*$/.test(f)).map((f) => [f, f])));
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(null); }
  };

  const save = async () => {
    setBusy('save'); setError(null);
    try { const c = await persist(); onSaved(c); } catch (e) { setError(errorInfo(e)); } finally { setBusy(null); }
  };

  const toggleField = (f: string) => setFieldMap((m) => { const n = { ...m }; if (f in n) delete n[f]; else n[f] = f.replace(/[^A-Za-z0-9_]/g, '_').replace(/^[^A-Za-z]+/, 'f_'); return n; });
  const set = (k: string, v: string) => setPParams((p) => ({ ...p, [k]: v }));
  const missing = !name.trim() || !/^https:\/\/.+/.test(baseUrl.trim()) || !idField.trim() || (authType !== 'none' && !secret && !saved?.has_secret) || (authType === 'api_key_header' && !headerName.trim());
  const fields = test?.ok ? test.detected_fields : Object.keys(fieldMap);

  return (
    <form className="dbc-card rest-form" onSubmit={(e) => { e.preventDefault(); if (!missing) void save(); }} autoComplete="off" aria-label={connection ? 'Edit REST connection' : 'Add REST connection'}>
      <h3>{connection ? `Edit ${connection.name}` : 'Add REST connection'}</h3>
      <Notice tone="info">Read-only: the server only sends GET requests. Credentials are encrypted and never shown again. Private-network, loopback and cloud-metadata addresses are blocked.</Notice>
      <ErrorBanner error={error} />
      <div className="rest-cols">
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} /></Field>
        <Field label="Base URL" hint="https only, no username or password in the URL."><input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" inputMode="url" /></Field>
        <Field label="Authentication">
          <select value={authType} onChange={(e) => setAuthType(e.target.value as RestAuthType)}>
            {(Object.keys(AUTH_LABEL) as RestAuthType[]).map((a) => <option key={a} value={a}>{AUTH_LABEL[a]}</option>)}
          </select>
        </Field>
        {authType === 'api_key_header' && <Field label="Header name" hint="For example X-Api-Key."><input value={headerName} onChange={(e) => setHeaderName(e.target.value)} /></Field>}
        {authType !== 'none' && (
          <label className="dbc-field"><span>{authType === 'basic' ? 'Username:password' : 'Secret'}</span>
            <div className="rest-secret">
              <input type={showSecret ? 'text' : 'password'} value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="new-password" placeholder={saved?.has_secret ? 'Stored. Type to replace.' : ''} aria-label="Secret" />
              <button type="button" className="dbc-btn" onClick={() => setShowSecret((s) => !s)} aria-label={showSecret ? 'Hide secret' : 'Show secret'}>{showSecret ? <EyeOff size={14} /> : <Eye size={14} />}</button>
            </div>
          </label>
        )}
        <Field label="Request path" hint="Starts with /. Only GET is used."><input value={path} onChange={(e) => setPath(e.target.value)} /></Field>
        <Field label="Records path" hint="Where the array is in the response (data.items). Empty if the response itself is the array."><input value={recordsPath} onChange={(e) => setRecordsPath(e.target.value)} /></Field>
        <Field label="Id field" hint="Unique per record. Records are stored by this value, so a re-sync never duplicates."><input value={idField} onChange={(e) => setIdField(e.target.value)} /></Field>
        <Field label="Updated field (optional)" hint="Enables incremental sync: the latest value is remembered."><input value={updatedField} onChange={(e) => setUpdatedField(e.target.value)} /></Field>
        {updatedField.trim() && <Field label="Since parameter" hint="Query parameter that receives the remembered value, e.g. updated_since."><input value={sinceParam} onChange={(e) => setSinceParam(e.target.value)} /></Field>}
        <Field label="Pagination">
          <select value={pType} onChange={(e) => setPType(e.target.value as RestPaginationType)}>
            <option value="none">None (single request)</option><option value="page">Page number</option><option value="offset">Offset / limit</option><option value="cursor">Cursor</option>
          </select>
        </Field>
        {pType === 'page' && <><Field label="Page parameter"><input value={pParams.page_param ?? ''} placeholder="page" onChange={(e) => set('page_param', e.target.value)} /></Field><Field label="Page size parameter"><input value={pParams.size_param ?? ''} placeholder="per_page" onChange={(e) => set('size_param', e.target.value)} /></Field></>}
        {pType === 'offset' && <><Field label="Offset parameter"><input value={pParams.offset_param ?? ''} placeholder="offset" onChange={(e) => set('offset_param', e.target.value)} /></Field><Field label="Limit parameter"><input value={pParams.limit_param ?? ''} placeholder="limit" onChange={(e) => set('limit_param', e.target.value)} /></Field></>}
        {pType === 'cursor' && <><Field label="Cursor parameter"><input value={pParams.cursor_param ?? ''} placeholder="cursor" onChange={(e) => set('cursor_param', e.target.value)} /></Field><Field label="Next-cursor path" hint="Where the next cursor is in the response."><input value={pParams.next_cursor_path ?? ''} placeholder="meta.next" onChange={(e) => set('next_cursor_path', e.target.value)} /></Field></>}
        {pType !== 'none' && <Field label="Page size"><input type="number" min={1} max={1000} value={pParams.page_size ?? ''} placeholder="100" onChange={(e) => set('page_size', e.target.value)} /></Field>}
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={() => void runTest()} disabled={busy !== null || missing}><Plug size={14} />{busy === 'test' ? 'Testing…' : 'Test connection'}</button>
      </div>
      {test && !test.ok && <Notice tone="crit"><strong>{test.message ?? 'The test failed.'}</strong>{test.status ? ` (HTTP ${test.status})` : ''}</Notice>}
      {test?.ok && (
        <div className="rest-test" aria-label="Test result">
          <Notice tone="good">Connected (HTTP {test.status}). {test.record_count_in_page ?? 0} record(s) in the first page.</Notice>
          <h4>Sample (first {test.sample.length})</h4>
          {test.sample.length === 0 ? <p className="rest-muted">No records returned.</p> : (
            <div className="rest-scroll"><table className="rest-table" aria-label="Sample records">
              <thead><tr>{Object.keys(test.sample[0]).map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{test.sample.map((r, i) => <tr key={i}>{Object.keys(test.sample[0]).map((c) => <td key={c}>{r[c]}</td>)}</tr>)}</tbody>
            </table></div>
          )}
        </div>
      )}

      {fields.length > 0 && (
        <fieldset className="rest-map">
          <legend>Field mapping</legend>
          <p className="rest-muted">Only the fields you tick are stored (max 40). Unticked fields are dropped. Long values are cut at 4,000 characters.</p>
          <table className="rest-table" aria-label="Field mapping">
            <thead><tr><th>Store</th><th>Source field</th><th>Column name</th></tr></thead>
            <tbody>{fields.map((f) => (
              <tr key={f}>
                <td><input type="checkbox" checked={f in fieldMap} onChange={() => toggleField(f)} aria-label={`Store ${f}`} /></td>
                <td><code>{f}</code></td>
                <td><input value={fieldMap[f] ?? ''} disabled={!(f in fieldMap)} onChange={(e) => setFieldMap((m) => ({ ...m, [f]: e.target.value }))} aria-label={`Column for ${f}`} /></td>
              </tr>
            ))}</tbody>
          </table>
        </fieldset>
      )}

      <div className="dbc-actions">
        <button type="button" className="dbc-btn" onClick={onCancel} disabled={busy !== null}>Cancel</button>
        <button type="submit" className="dbc-btn" data-variant="primary" disabled={busy !== null || missing}><Save size={14} />{busy === 'save' ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

/** Generic REST API connector: many connections per organization, read-only GET, optional signed webhook. */
export default function RestApi() {
  const { showToast } = useToast();
  const [conns, setConns] = useState<RestConnection[] | null>(null);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [migration, setMigration] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'form'; connection: RestConnection | null }>({ kind: 'list' });
  const [confirm, setConfirm] = useState<RestConnection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ id: string; hook: WebhookSecret } | null>(null);

  const load = useCallback(async () => {
    try { setConns((await restConnectorApi.list()).connections); setError(null); setMigration(false); }
    catch (e) { const info = errorInfo(e); if (info.code === 'migration_pending') setMigration(true); else setError(info); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setError(null);
    try { await fn(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(null); }
  };
  const replace = (c: RestConnection) => setConns((list) => (list ?? []).map((x) => (x.id === c.id ? c : x)));

  const syncIt = (c: RestConnection) => act(`sync:${c.id}`, async () => { const r = await restConnectorApi.sync(c.id); replace(r.connection); showToast('info', 'Sync started.'); await load(); });
  const remove = (c: RestConnection) => act(`del:${c.id}`, async () => { await restConnectorApi.remove(c.id); setConfirm(null); showToast('success', `"${c.name}" deleted. Imported records are kept.`); await load(); });
  const enableHook = (c: RestConnection) => act(`hook:${c.id}`, async () => {
    const r = await restConnectorApi.update(c.id, { webhook_enabled: true }); replace(r.connection); if (r.webhook) setReveal({ id: c.id, hook: r.webhook });
  });
  const disableHook = (c: RestConnection) => act(`hook:${c.id}`, async () => { replace((await restConnectorApi.update(c.id, { webhook_enabled: false })).connection); });
  const rotate = (c: RestConnection) => act(`hook:${c.id}`, async () => {
    const r = await restConnectorApi.rotateWebhook(c.id); replace(r.connection); if (r.webhook) setReveal({ id: c.id, hook: r.webhook });
  });

  if (migration) return <div className="dbc"><Notice tone="warn"><strong>One-time update needed</strong><p>The REST connector needs a database update. Ask an administrator to run the pending migrations.</p></Notice></div>;

  if (view.kind === 'form') {
    return (
      <div className="dbc rest">
        <RestForm
          connection={view.connection}
          onCancel={() => { setView({ kind: 'list' }); void load(); }}
          onSaved={(c) => { setView({ kind: 'list' }); showToast('success', `"${c.name}" saved.`); void load(); }}
        />
      </div>
    );
  }

  return (
    <div className="dbc rest">
      <section className="rest-head">
        <div>
          <h2><Globe size={18} aria-hidden /> REST API</h2>
          <p>Pull records from any JSON API, or let it push them to you with a signed webhook. Read-only GET requests only; secrets are encrypted and never shown again; private network addresses are blocked.</p>
        </div>
        <button className="dbc-btn" data-variant="primary" onClick={() => setView({ kind: 'form', connection: null })}><Plus size={14} />Add REST connection</button>
      </section>
      <ErrorBanner error={error} />
      {error && <button className="dbc-btn" onClick={() => void load()}>Retry</button>}
      <div aria-live="polite">{conns === null && !error && <div className="dbc-grid" aria-label="Loading connections">{[0, 1].map((i) => <div key={i} className="dbc-card dbc-skeleton" />)}</div>}</div>
      {conns?.length === 0 && (
        <div className="dbc-empty">
          <div className="dbc-empty-orb" aria-hidden />
          <h3>No REST connections yet</h3>
          <p>Add an API endpoint to import its records on demand, or enable a webhook to receive them as they happen.</p>
        </div>
      )}
      <div className="dbc-grid">
        {(conns ?? []).map((c) => {
          const running = c.last_sync_status === 'running';
          const hook = reveal?.id === c.id ? reveal.hook : null;
          return (
            <article key={c.id} className="dbc-card dbc-conn" aria-label={c.name}>
              <div className="dbc-card-top"><div><h3>{c.name}</h3><small className="rest-url">{c.base_url}{c.request_path}</small></div><Pill value={c.status} /></div>
              <dl className="dbc-facts">
                <div><dt>Records</dt><dd>{c.record_count.toLocaleString()}</dd></div>
                <div><dt>Last sync</dt><dd>{c.last_sync_at ? `${formatDate(c.last_sync_at)} · ${c.last_sync_status}` : 'Never'}</dd></div>
                <div><dt>Auth</dt><dd>{AUTH_LABEL[c.auth_type]}{c.has_secret ? ' · secret stored' : ''}</dd></div>
              </dl>
              {c.last_sync_message && <Notice tone={c.last_sync_status === 'failed' ? 'crit' : 'info'}>{c.last_sync_message}</Notice>}
              {c.status === 'error' && c.status_message && !c.last_sync_message && <Notice tone="crit">{c.status_message}</Notice>}
              <div className="dbc-actions">
                <button className="dbc-btn" data-variant="primary" onClick={() => void syncIt(c)} disabled={!!busy || running}><RefreshCw size={14} />{running ? 'Syncing…' : 'Sync now'}</button>
                <button className="dbc-btn" onClick={() => setView({ kind: 'form', connection: c })} disabled={!!busy}><Pencil size={14} />Edit</button>
                <button className="dbc-btn" data-variant="danger" onClick={() => setConfirm(c)} disabled={!!busy}><Trash2 size={14} />Delete</button>
              </div>
              <section className="rest-hook" aria-label={`Webhook for ${c.name}`}>
                <h4><Webhook size={14} aria-hidden /> Webhook</h4>
                {hook && <WebhookReveal hook={hook} onDone={() => setReveal(null)} />}
                {!hook && c.webhook_enabled && c.webhook_url && (
                  <>
                    <div className="rest-copy"><span>URL</span><code>{c.webhook_url}</code></div>
                    <p className="rest-muted">The signing secret is not shown again. Rotate it to get a new one (the old one stops working immediately).</p>
                    <div className="dbc-actions">
                      <button className="dbc-btn" onClick={() => void rotate(c)} disabled={!!busy}><RotateCw size={14} />Rotate secret</button>
                      <button className="dbc-btn" onClick={() => void disableHook(c)} disabled={!!busy}>Disable</button>
                    </div>
                  </>
                )}
                {!hook && !c.webhook_enabled && (
                  <div className="dbc-actions"><button className="dbc-btn" onClick={() => void enableHook(c)} disabled={!!busy}>Enable webhook</button></div>
                )}
                <SigningHelp />
              </section>
            </article>
          );
        })}
      </div>
      {confirm && (
        <ConfirmDialog
          title={`Delete "${confirm.name}"?`}
          body="The connection, its stored credential and its webhook are deleted. Records already imported stay in the Brain."
          confirmLabel="Delete" busy={busy === `del:${confirm.id}`} onConfirm={() => void remove(confirm)} onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
