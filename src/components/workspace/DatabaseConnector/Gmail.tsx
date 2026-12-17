import { useEffect, useState } from 'react';
import { Inbox, Lock, Mail, ShieldCheck } from 'lucide-react';
import { googleWorkspaceApi, type GmailScopeBody, type GwsLabel } from '../../../api/googleWorkspace';
import GoogleWorkspaceConnector, { type GwsConfig, type GwsScopeProps } from './GoogleWorkspaceConnector';
import { gwsScope, type GwsCallbackProp } from './useGoogleWorkspace';

export const MAX_GMAIL_LABELS = 10;
const DAYS = [30, 90, 180, 365] as const;
type Days = GmailScopeBody['days_back'];

const CONFIG: GwsConfig = {
  title: 'Gmail', Icon: Mail, eyebrow: 'Read-only · You pick the labels', itemsLabel: 'Messages indexed', api: 'Gmail API',
  blurb: 'Bring authorised mail from the labels you choose into searchable intelligence. Nothing in your mailbox is ever changed.',
  signInBlurb: 'You will sign in with Google and allow read-only access to Gmail. Nothing is changed in your mailbox, and you choose which labels and how far back to read next.',
  scopeStepHint: 'Pick Gmail labels',
  aside: [
    { title: 'What gets imported', Icon: Inbox, items: [
      'Messages under the labels you tick (up to 10), within the time window you pick',
      'Sender, subject, date, labels and a short text excerpt are kept, with a link back to Gmail',
      'Later syncs read only what changed since the last one',
    ] },
    { title: 'Safety', Icon: ShieldCheck, items: [
      'Read-only access (gmail.readonly). Nothing in Google is changed',
      'Attachments and recipient lists are never read or stored',
      'Drafts, spam and trash are skipped',
      'Your sign-in is encrypted and can be removed any time',
      'Sync runs only when you press Sync now',
    ] },
  ],
};

/** Choose up to 10 labels and how many days back to read. */
function GmailScope({ conn, busy, act, onSaved, onCancel }: GwsScopeProps) {
  const prior = gwsScope(conn);
  const [labels, setLabels] = useState<GwsLabel[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() => (Array.isArray(prior.label_ids) ? (prior.label_ids as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, MAX_GMAIL_LABELS) : []));
  const [days, setDays] = useState<Days>(() => (DAYS as readonly number[]).includes(prior.days_back as number) ? (prior.days_back as Days) : 90);

  useEffect(() => { void act('labels', async () => { setLabels((await googleWorkspaceApi.labels()).labels ?? []); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const full = picked.length >= MAX_GMAIL_LABELS;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_GMAIL_LABELS ? p : [...p, id]));
  const save = () => void act('scope', async () => { onSaved(await googleWorkspaceApi.setGmailScope({ label_ids: picked, days_back: days })); });

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose what Gmail reads">
      <div className="ms-picker-head">
        <h3>Gmail labels</h3>
        <span className="ms-count" aria-live="polite" data-full={String(full)}>{picked.length} of {MAX_GMAIL_LABELS} selected</span>
      </div>
      {labels === null && <div className="gd-tiles" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="dbc-skeleton gd-tile-skel" />)}</div>}
      {labels?.length === 0 && <p className="dbc-muted">No labels were found in this mailbox.</p>}
      {labels && labels.length > 0 && (
        <ul className="ms-checks" aria-label="Gmail labels">
          {labels.map((l) => {
            const on = picked.includes(l.id);
            return (
              <li key={l.id} data-on={String(on)}>
                <label>
                  <input type="checkbox" aria-label={l.name} checked={on} disabled={!on && full} onChange={() => toggle(l.id)} />
                  <span className="ms-check-name">{l.name}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {full && <small className="ms-note">You have reached the limit of {MAX_GMAIL_LABELS} labels. Untick one to choose another.</small>}

      <div className="ms-options">
        <div className="ms-option">
          <span id="gws-days-label"><strong>How far back</strong><small>Only messages from this many days are read.</small></span>
          <div className="ms-seg" role="radiogroup" aria-labelledby="gws-days-label">
            {DAYS.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={days === d} data-on={String(days === d)} onClick={() => setDays(d)}>{d} days</button>
            ))}
          </div>
        </div>
      </div>

      <div className="ms-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Read-only: nothing in Gmail is ever changed, moved or deleted.</li>
          <li>Attachments are never read, and recipient lists are never stored.</li>
          <li>Drafts, spam and trash are skipped.</li>
          <li>Only the sender, subject, date, labels and a short text excerpt of each message are kept.</li>
        </ul>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={save} disabled={picked.length === 0 || busy === 'scope'}>{busy === 'scope' ? 'Saving…' : 'Use this scope'}</button>
        <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
        {picked.length === 0 && labels && labels.length > 0 && <small className="ms-note">Tick at least one label.</small>}
      </div>
    </div>
  );
}

export default function Gmail({ callback = null }: { callback?: GwsCallbackProp }) {
  return <GoogleWorkspaceConnector service="gmail" callback={callback} config={CONFIG} renderScope={(p) => <GmailScope {...p} />} />;
}
