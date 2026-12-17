import { useEffect, useState } from 'react';
import { CalendarDays, CalendarRange, Lock, ShieldCheck } from 'lucide-react';
import { googleWorkspaceApi, type CalendarScopeBody, type GwsCalendar } from '../../../api/googleWorkspace';
import GoogleWorkspaceConnector, { type GwsConfig, type GwsScopeProps } from './GoogleWorkspaceConnector';
import { gwsScope, type GwsCallbackProp } from './useGoogleWorkspace';

export const MAX_CALENDARS = 5;
const DAYS = [30, 90, 180, 365] as const;
type Days = CalendarScopeBody['days_back'];

const CONFIG: GwsConfig = {
  title: 'Google Calendar', Icon: CalendarDays, eyebrow: 'Read-only · You pick the calendars', itemsLabel: 'Events indexed', api: 'Google Calendar API',
  blurb: 'Bring events from the calendars you choose into searchable intelligence. Nothing in your calendar is ever changed.',
  signInBlurb: 'You will sign in with Google and allow read-only access to Calendar. Nothing is changed in your calendars, and you choose which calendars and how far back to read next.',
  scopeStepHint: 'Pick calendars',
  aside: [
    { title: 'What gets imported', Icon: CalendarRange, items: [
      'Events from the calendars you tick (up to 5), from your chosen number of days back to 30 days ahead',
      'Title, start and end, organizer, location, a short description excerpt and a link back to Google Calendar',
      'Later syncs read only what changed since the last one',
    ] },
    { title: 'Safety', Icon: ShieldCheck, items: [
      'Read-only access (calendar.readonly). Nothing in Google is changed',
      'Private events are skipped, and cancelled events are not imported',
      'Attendee lists are never stored',
      'Your sign-in is encrypted and can be removed any time',
      'Sync runs only when you press Sync now',
    ] },
  ],
};

/** Choose up to 5 calendars and how many days back to read. */
function CalendarScope({ conn, busy, act, onSaved, onCancel }: GwsScopeProps) {
  const prior = gwsScope(conn);
  const [cals, setCals] = useState<GwsCalendar[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() => (Array.isArray(prior.calendar_ids) ? (prior.calendar_ids as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, MAX_CALENDARS) : []));
  const [days, setDays] = useState<Days>(() => (DAYS as readonly number[]).includes(prior.days_back as number) ? (prior.days_back as Days) : 90);

  useEffect(() => { void act('calendars', async () => { setCals((await googleWorkspaceApi.calendars()).calendars ?? []); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const full = picked.length >= MAX_CALENDARS;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= MAX_CALENDARS ? p : [...p, id]));
  const save = () => void act('scope', async () => { onSaved(await googleWorkspaceApi.setCalendarScope({ calendar_ids: picked, days_back: days })); });

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose what Google Calendar reads">
      <div className="ms-picker-head">
        <h3>Calendars</h3>
        <span className="ms-count" aria-live="polite" data-full={String(full)}>{picked.length} of {MAX_CALENDARS} selected</span>
      </div>
      {cals === null && <div className="gd-tiles" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="dbc-skeleton gd-tile-skel" />)}</div>}
      {cals?.length === 0 && <p className="dbc-muted">No readable calendars were found for this account.</p>}
      {cals && cals.length > 0 && (
        <ul className="ms-checks" aria-label="Calendars">
          {cals.map((c) => {
            const on = picked.includes(c.id);
            return (
              <li key={c.id} data-on={String(on)}>
                <label>
                  <input type="checkbox" aria-label={c.name} checked={on} disabled={!on && full} onChange={() => toggle(c.id)} />
                  <span className="ms-check-name">{c.name}</span>
                  {c.primary && <small>Primary calendar</small>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {full && <small className="ms-note">You have reached the limit of {MAX_CALENDARS} calendars. Untick one to choose another.</small>}

      <div className="ms-options">
        <div className="ms-option">
          <span id="gws-cal-days-label"><strong>How far back</strong><small>Events from this many days ago, up to 30 days ahead, are read.</small></span>
          <div className="ms-seg" role="radiogroup" aria-labelledby="gws-cal-days-label">
            {DAYS.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={days === d} data-on={String(days === d)} onClick={() => setDays(d)}>{d} days</button>
            ))}
          </div>
        </div>
      </div>

      <div className="ms-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Read-only: nothing in Google Calendar is ever changed or deleted.</li>
          <li>Private events are skipped, and cancelled events are not imported.</li>
          <li>Attendee lists are never stored.</li>
          <li>Only the title, time, organizer, location and a short description excerpt of each event are kept.</li>
        </ul>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={save} disabled={picked.length === 0 || busy === 'scope'}>{busy === 'scope' ? 'Saving…' : 'Use this scope'}</button>
        <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
        {picked.length === 0 && cals && cals.length > 0 && <small className="ms-note">Tick at least one calendar.</small>}
      </div>
    </div>
  );
}

export default function GoogleCalendar({ callback = null }: { callback?: GwsCallbackProp }) {
  return <GoogleWorkspaceConnector service="calendar" callback={callback} config={CONFIG} renderScope={(p) => <CalendarScope {...p} />} />;
}
