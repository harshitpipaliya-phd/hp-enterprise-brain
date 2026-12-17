import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import type { AtlassianState } from '../../../api/atlassianNotion';
import { Notice } from './parts';

/** Animates a counter up to its target (skipped when prefers-reduced-motion is set). */
export function useCountUpValue(target: number): number {
  const [v, setV] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      from.current === target
    ) {
      setV(target);
      from.current = target;
      return;
    }

    const start = performance.now();
    const a = from.current;
    let raf = 0;

    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 900);
      setV(Math.round(a + (target - a) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return v;
}

/** Shared OAuth 2.0 (3LO) app credentials form for Confluence Cloud and Jira Cloud. Secret is write-only. */
export function AtlassianKeyForm({
  state,
  replacing,
  busy,
  permissions,
  onSave,
  onCancel,
}: {
  state: AtlassianState;
  replacing: boolean;
  busy: boolean;
  permissions: string;
  onSave: (clientId: string, secret: string) => void;
  onCancel?: () => void;
}) {
  const [clientId, setClientId] = useState('');
  const [secret, setSecret] = useState('');
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyUri = async () => {
    try {
      await navigator.clipboard.writeText(state.redirect_uri);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable: URI remains selectable */
    }
  };

  const ready = !!clientId.trim() && secret.trim().length >= 8 && state.credentials.can_save;

  return (
    <div className="gd-card gd-setup">
      <h3>{replacing ? 'Replace Atlassian app credentials' : 'Connect your Atlassian OAuth app'}</h3>
      <p>
        Create an OAuth 2.0 (3LO) app in the Atlassian Developer Console once, then paste its keys here. Confluence
        Cloud and Jira Cloud share this one app. The secret is stored encrypted and never shown again.
      </p>
      <ol className="gd-steps">
        <li>
          Open <strong>developer.atlassian.com/console/myapps</strong> and create an <strong>OAuth 2.0 integration</strong>.
        </li>
        <li>
          Under <strong>Authorization → Callback URL</strong>, add:
          <span className="gd-uri">
            <code>{state.redirect_uri}</code>
            <button type="button" className="dbc-btn" onClick={() => void copyUri()}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </span>
        </li>
        <li>
          Under <strong>Permissions</strong>, enable the read-only scopes: {permissions}.
        </li>
        <li>
          Under <strong>Settings</strong>, copy the <strong>Client ID</strong> and <strong>Secret</strong> and paste them below.
        </li>
      </ol>
      {!state.credentials.can_save && (
        <Notice tone="warn">
          Saving keys needs a one-time database update. Ask an administrator to run the pending migrations (<code>php artisan migrate</code>).
        </Notice>
      )}
      <form
        className="gd-keys"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSave(clientId.trim(), secret.trim());
        }}
      >
        <label className="dbc-field">
          <span>Client ID</span>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="Your Atlassian OAuth Client ID"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          />
        </label>
        <div className="dbc-field">
          <span>Client secret</span>
          <div className="gd-secret">
            <input
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              spellCheck={false}
              aria-label="Client secret"
              placeholder="Paste the secret"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
            <button
              type="button"
              className="gd-eye"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? 'Hide secret' : 'Show secret'}
              aria-pressed={show}
            >
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>
        <div className="dbc-actions">
          <button type="submit" className="dbc-btn dbc-btn-glow" data-variant="primary" disabled={!ready || busy}>
            <KeyRound size={14} />
            {busy ? 'Saving…' : 'Save and continue'}
          </button>
          {onCancel && (
            <button type="button" className="dbc-btn" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
        <small className="gd-lock">
          <Lock size={12} aria-hidden /> Encrypted with your server key. Only you can replace or remove it.
        </small>
      </form>
    </div>
  );
}

/** Aside card row showing the saved Atlassian app Client ID with Replace / Remove controls. */
export function AtlassianAppRow({
  state,
  busy,
  onReplace,
  onRemove,
}: {
  state: AtlassianState;
  busy: boolean;
  onReplace: () => void;
  onRemove: () => void;
}) {
  if (state.credentials.source !== 'app') return null;

  return (
    <div className="gd-side-card">
      <h4>
        <KeyRound size={15} aria-hidden /> Atlassian app
      </h4>
      <div className="gd-appkeys">
        <span>
          <KeyRound size={13} aria-hidden /> Client ID: <code>{state.credentials.client_id}</code>
        </span>
        <button type="button" className="dbc-btn" onClick={onReplace}>
          Replace
        </button>
        <button type="button" className="dbc-btn" data-variant="danger" onClick={onRemove} disabled={busy}>
          Remove
        </button>
      </div>
    </div>
  );
}
