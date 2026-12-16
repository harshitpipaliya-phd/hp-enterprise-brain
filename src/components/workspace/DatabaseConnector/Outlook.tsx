import { useEffect, useState } from 'react';
import { Inbox, Lock, Mail, ShieldCheck } from 'lucide-react';
import { microsoftApi, type MsMailFolder, type OutlookScopeBody } from '../../../api/microsoft';
import MicrosoftConnector, { type MsConfig, type MsScopeProps } from './MicrosoftConnector';
import { scopeOf } from './msScope';
import type { MsCallback } from './useMicrosoft';

export const MAX_MAIL_FOLDERS = 10;
const DAYS = [30, 90, 180, 365] as const;
type Days = OutlookScopeBody['days_back'];

const CONFIG: MsConfig = {
  title: 'Outlook', Icon: Mail, eyebrow: 'Read-only · You pick the folders', itemsLabel: 'Items indexed',
  blurb: 'Bring authorised mail and calendar from the folders you choose into searchable intelligence. Nothing in your mailbox is ever changed.',
  signInBlurb: 'You will sign in with Microsoft and allow read-only access. Nothing is changed in your mailbox, and you choose which folders and how far back to read next.',
  permissions: 'Mail.Read, Calendars.Read, User.Read and offline_access (all read-only)',
  scopeStepHint: 'Pick mail folders', disconnectNote: 'Items already imported stay in the Brain.',
  aside: [
    { title: 'What gets imported', Icon: Inbox, items: [
      'Messages from the mail folders you tick (up to 10), within the time window you pick',
      'Only the sender and a short text excerpt are kept',
      'Calendar events too, if you switch calendar on',
    ] },
    { title: 'Safety', Icon: ShieldCheck, items: [
      'Read-only access. Nothing in Microsoft is changed',
      'Attachments are never read; private and confidential messages and drafts are skipped',
      'Your sign-in is encrypted and can be removed any time',
      'Sync runs only when you press Sync now',
    ] },
  ],
};

/** Choose up to 10 mail folders, optional calendar, and how many days back to read. */
function OutlookScope({ conn, busy, act, onSaved, onCancel }: MsScopeProps) {
  const prior = scopeOf(conn);
  const [folders, setFolders] = useState<MsMailFolder[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() => (Array.isArray(prior.folder_ids) ? (prior.folder_ids as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, MAX_MAIL_FOLDERS) : []));
  const [calendar, setCalendar] = useState(prior.include_calendar === true);
  const [days, setDays] = useState<Days>(() => (DAYS as readonly number[]).includes(prior.days_back as number) ? (prior.days_back as Days) : 90);

  useEffect(() => { void act('mailfolders', async () => { setFolders((await microsoftApi.outlookFolders()).folders ?? []); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const full = picked.length >= MAX_MAIL_FOLDERS;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_MAIL_FOLDERS ? p : [...p, id]));
  const save = () => void act('scope', async () => { onSaved(await microsoftApi.setOutlookScope({ folder_ids: picked, include_calendar: calendar, days_back: days })); });

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose what Outlook reads">
      <div className="ms-picker-head">
        <h3>Mail folders</h3>
        <span className="ms-count" aria-live="polite" data-full={String(full)}>{picked.length} of {MAX_MAIL_FOLDERS} selected</span>
      </div>
      {folders === null && <div className="gd-tiles" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="dbc-skeleton gd-tile-skel" />)}</div>}
      {folders?.length === 0 && <p className="dbc-muted">No mail folders were found in this mailbox.</p>}
      {folders && folders.length > 0 && (
        <ul className="ms-checks" aria-label="Mail folders">
          {folders.map((f) => {
            const on = picked.includes(f.id);
            return (
              <li key={f.id} data-on={String(on)}>
                <label>
                  <input type="checkbox" aria-label={f.name} checked={on} disabled={!on && full} onChange={() => toggle(f.id)} />
                  <span className="ms-check-name">{f.name}</span>
                  <small>{f.total_items === null ? '—' : `${f.total_items.toLocaleString()} items`}</small>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {full && <small className="ms-note">You have reached the limit of {MAX_MAIL_FOLDERS} folders. Untick one to choose another.</small>}

      <div className="ms-options">
        <div className="ms-option">
          <span id="ms-cal-label"><strong>Include calendar</strong><small>Also read upcoming and past calendar events in the same window.</small></span>
          <button type="button" role="switch" aria-checked={calendar} aria-labelledby="ms-cal-label" className="ms-switch" onClick={() => setCalendar((v) => !v)}><i aria-hidden /></button>
        </div>
        <div className="ms-option">
          <span id="ms-days-label"><strong>How far back</strong><small>Only items from this many days are read.</small></span>
          <div className="ms-seg" role="radiogroup" aria-labelledby="ms-days-label">
            {DAYS.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={days === d} data-on={String(days === d)} onClick={() => setDays(d)}>{d} days</button>
            ))}
          </div>
        </div>
      </div>

      <div className="ms-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Read-only: nothing in Microsoft is ever changed, moved or deleted.</li>
          <li>Attachments are never read.</li>
          <li>Private and confidential messages and drafts are skipped.</li>
          <li>Only the sender and a short text excerpt of each message are kept.</li>
        </ul>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={save} disabled={picked.length === 0 || busy === 'scope'}>{busy === 'scope' ? 'Saving…' : 'Use this scope'}</button>
        <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
        {picked.length === 0 && folders && folders.length > 0 && <small className="ms-note">Tick at least one folder.</small>}
      </div>
    </div>
  );
}

export default function Outlook({ callback = null }: { callback?: MsCallback }) {
  return <MicrosoftConnector service="outlook" callback={callback} config={CONFIG} renderScope={(p) => <OutlookScope {...p} />} />;
}
