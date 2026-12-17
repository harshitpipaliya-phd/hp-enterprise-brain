import { useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import type { MsState } from '../../../api/microsoft';
import { Notice } from './parts';

const DEFAULT_DIRECTORY = 'organizations';

/** The "Connect your Microsoft app" form shared by SharePoint and Outlook. The secret is write-only: it is never rendered back. */
export function MicrosoftKeyForm({ state, replacing, busy, permissions, onSave, onCancel }: {
  state: MsState; replacing: boolean; busy: boolean; permissions: string; onSave: (clientId: string, secret: string, directory: string) => void; onCancel?: () => void;
}) {
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [directory, setDirectory] = useState(state.credentials.directory || DEFAULT_DIRECTORY);
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyUri = async () => {
    try { await navigator.clipboard.writeText(state.redirect_uri); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard unavailable: the URI is selectable text */ }
  };
  const ready = !!clientId.trim() && secret.trim().length >= 8 && state.credentials.can_save;

  return (
    <div className="gd-card gd-setup">
      <h3>{replacing ? 'Replace Microsoft app credentials' : 'Connect your Microsoft app'}</h3>
      <p>Register a free app in Microsoft Entra ID once, then paste its keys here. Your Microsoft connectors (SharePoint, Outlook, OneDrive, Teams) share this one app. The secret is stored encrypted and never shown again.</p>
      <ol className="gd-steps">
        <li>In the <strong>Microsoft Entra admin center</strong>, open <strong>App registrations → New registration</strong> and choose the <strong>Web</strong> platform.</li>
        <li>
          Add this <strong>Redirect URI</strong>:
          <span className="gd-uri"><code>{state.redirect_uri}</code>
            <button type="button" className="dbc-btn" onClick={() => void copyUri()}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button></span>
        </li>
        <li>Under <strong>API permissions</strong>, add the delegated Microsoft Graph permissions: {permissions}, then grant admin consent if your directory requires it.</li>
        <li>Under <strong>Certificates &amp; secrets</strong>, create a client secret and copy its <strong>Value</strong>.</li>
        <li>Paste the <strong>Application (client) ID</strong>, the secret and your <strong>Directory (tenant) ID</strong> below.</li>
      </ol>
      {!state.credentials.can_save && <Notice tone="warn">Saving keys needs a one-time database update. Ask an administrator to run the pending migrations (<code>php artisan migrate</code>).</Notice>}
      <form className="gd-keys" onSubmit={(e) => { e.preventDefault(); if (ready) onSave(clientId.trim(), secret.trim(), directory.trim() || DEFAULT_DIRECTORY); }}>
        <label className="dbc-field"><span>Client ID</span>
          <input type="text" autoComplete="off" spellCheck={false} placeholder="00000000-0000-0000-0000-000000000000" value={clientId} onChange={(e) => setClientId(e.target.value)} />
        </label>
        <div className="dbc-field">
          <span>Client secret</span>
          <div className="gd-secret">
            <input type={show ? 'text' : 'password'} autoComplete="new-password" spellCheck={false} aria-label="Client secret" placeholder="Paste the secret value" value={secret} onChange={(e) => setSecret(e.target.value)} />
            <button type="button" className="gd-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide secret' : 'Show secret'} aria-pressed={show}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          </div>
        </div>
        <div className="dbc-field">
          <span id="ms-directory-label">Directory (tenant) ID</span>
          <input id="ms-directory" type="text" autoComplete="off" spellCheck={false} aria-labelledby="ms-directory-label" aria-describedby="ms-directory-hint" value={directory} onChange={(e) => setDirectory(e.target.value)} />
          <small id="ms-directory-hint">Leave as <code>{DEFAULT_DIRECTORY}</code> to allow any work or school account, or paste your directory ID to restrict sign-in to one organization.</small>
        </div>
        <div className="dbc-actions">
          <button type="submit" className="dbc-btn dbc-btn-glow" data-variant="primary" disabled={!ready || busy}><KeyRound size={14} />{busy ? 'Saving…' : 'Save and continue'}</button>
          {onCancel && <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>}
        </div>
        <small className="gd-lock"><Lock size={12} aria-hidden /> Encrypted with your server key. Only you can replace or remove it.</small>
      </form>
    </div>
  );
}

/** Aside row showing which Microsoft app is in use, with Replace / Remove when it was saved in the app. */
export function MicrosoftAppRow({ state, busy, onReplace, onRemove }: { state: MsState; busy: boolean; onReplace: () => void; onRemove: () => void }) {
  if (state.credentials.source === 'app') {
    return (
      <div className="gd-appkeys">
        <span><KeyRound size={13} aria-hidden /> App ID: <code>{state.credentials.client_id}</code></span>
        <button type="button" className="dbc-btn" onClick={onReplace}>Replace</button>
        <button type="button" className="dbc-btn" data-variant="danger" onClick={onRemove} disabled={busy}>Remove</button>
      </div>
    );
  }
  if (state.credentials.source === 'server') return <p className="ms-note">Provided by server configuration. Ask an administrator to change it.</p>;
  return null;
}
