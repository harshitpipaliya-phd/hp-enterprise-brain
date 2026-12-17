import { useEffect, useMemo, useState } from 'react';
import { Lock, MessagesSquare, ShieldCheck } from 'lucide-react';
import { microsoftApi, type MsTeamsChannel, type TeamsScopeBody } from '../../../api/microsoft';
import MicrosoftConnector, { type MsConfig, type MsScopeProps } from './MicrosoftConnector';
import { scopeOf } from './msScope';
import type { MsCallback } from './useMicrosoft';

export const MAX_TEAMS_CHANNELS = 10;
const DAYS = [30, 90, 180, 365] as const;
type Days = TeamsScopeBody['days_back'];
const keyOf = (c: { team_id: string; channel_id: string }) => `${c.team_id}|${c.channel_id}`;

const CONFIG: MsConfig = {
  title: 'Microsoft Teams', Icon: MessagesSquare, eyebrow: 'Read-only · You pick the channels', itemsLabel: 'Messages indexed',
  blurb: 'Bring the conversations from the Teams channels you choose into searchable intelligence. Nothing in Teams is ever changed.',
  signInBlurb: 'You will sign in with Microsoft and allow read-only access to channel messages. Nothing is changed in Teams, and you choose up to 10 channels and how far back to read next.',
  permissions: 'Team.ReadBasic.All, Channel.ReadBasic.All, ChannelMessage.Read.All, User.Read and offline_access (all read-only). ChannelMessage.Read.All requires ADMINISTRATOR consent: a Microsoft 365 admin must click "Grant admin consent" for the directory, or sign-in will be refused',
  scopeStepHint: 'Pick channels', disconnectNote: 'Messages already imported stay in the Brain.',
  aside: [
    { title: 'What gets imported', Icon: MessagesSquare, items: [
      'Messages and replies from the channels you tick (up to 10), within the time window you pick',
      'Sender name, time, channel, link and a short text excerpt are kept',
      'Chats, direct messages and meeting transcripts are not included in this version',
    ] },
    { title: 'Safety', Icon: ShieldCheck, items: [
      'Read-only access. Nothing in Teams is changed',
      'Files, attachments and system events are never read',
      'Your sign-in is encrypted and can be removed any time',
      'Sync runs only when you press Sync now',
    ] },
  ],
};

/** Choose up to 10 channels (grouped by team) and how many days back to read. */
function TeamsScope({ conn, busy, act, onSaved, onCancel }: MsScopeProps) {
  const prior = scopeOf(conn);
  const [channels, setChannels] = useState<MsTeamsChannel[] | null>(null);
  const [picked, setPicked] = useState<string[]>(() => (Array.isArray(prior.channels)
    ? (prior.channels as Array<Record<string, unknown>>).filter((c) => typeof c?.team_id === 'string' && typeof c?.channel_id === 'string').map((c) => `${c.team_id}|${c.channel_id}`).slice(0, MAX_TEAMS_CHANNELS)
    : []));
  const [days, setDays] = useState<Days>(() => (DAYS as readonly number[]).includes(prior.days_back as number) ? (prior.days_back as Days) : 90);

  useEffect(() => { void act('channels', async () => { setChannels((await microsoftApi.teamsChannels()).channels ?? []); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const m = new Map<string, { name: string; items: MsTeamsChannel[] }>();
    for (const c of channels ?? []) { const g = m.get(c.team_id) ?? { name: c.team_name, items: [] }; g.items.push(c); m.set(c.team_id, g); }
    return [...m.entries()];
  }, [channels]);

  const full = picked.length >= MAX_TEAMS_CHANNELS;
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length >= MAX_TEAMS_CHANNELS ? p : [...p, k]));
  const save = () => void act('scope', async () => {
    onSaved(await microsoftApi.setTeamsScope({ channels: picked.map((k) => { const [team_id, ...rest] = k.split('|'); return { team_id, channel_id: rest.join('|') }; }), days_back: days }));
  });

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose what Teams reads">
      <div className="ms-picker-head">
        <h3>Channels</h3>
        <span className="ms-count" aria-live="polite" data-full={String(full)}>{picked.length} of {MAX_TEAMS_CHANNELS} selected</span>
      </div>
      {channels === null && <div className="gd-tiles" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="dbc-skeleton gd-tile-skel" />)}</div>}
      {channels?.length === 0 && <p className="dbc-muted">No channels were found in the teams this account belongs to.</p>}
      {groups.map(([teamId, g]) => (
        <section key={teamId} aria-label={`Team ${g.name}`}>
          <h4 className="ms-note">{g.name}</h4>
          <ul className="ms-checks" aria-label={`Channels in ${g.name}`}>
            {g.items.map((c) => {
              const k = keyOf(c); const on = picked.includes(k);
              return (
                <li key={k} data-on={String(on)}>
                  <label>
                    <input type="checkbox" aria-label={`${g.name} › ${c.channel_name}`} checked={on} disabled={!on && full} onChange={() => toggle(k)} />
                    <span className="ms-check-name">{c.channel_name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {full && <small className="ms-note">You have reached the limit of {MAX_TEAMS_CHANNELS} channels. Untick one to choose another.</small>}

      <div className="ms-options">
        <div className="ms-option">
          <span id="ms-tdays-label"><strong>How far back</strong><small>Only messages from this many days are read the first time.</small></span>
          <div className="ms-seg" role="radiogroup" aria-labelledby="ms-tdays-label">
            {DAYS.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={days === d} data-on={String(days === d)} onClick={() => setDays(d)}>{d} days</button>
            ))}
          </div>
        </div>
      </div>

      <div className="ms-privacy" role="note" aria-label="Privacy">
        <Lock size={16} aria-hidden />
        <ul>
          <li>Read-only: nothing in Teams is ever changed, sent or deleted.</li>
          <li>Channel messages only. Chats, direct messages, meeting transcripts and files are not read.</li>
          <li>System events and deleted messages are skipped.</li>
          <li>Only the sender, time and a short text excerpt of each message are kept.</li>
        </ul>
      </div>

      <div className="dbc-actions">
        <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={save} disabled={picked.length === 0 || busy === 'scope'}>{busy === 'scope' ? 'Saving…' : 'Use this scope'}</button>
        <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
        {picked.length === 0 && channels && channels.length > 0 && <small className="ms-note">Tick at least one channel.</small>}
      </div>
    </div>
  );
}

export default function Teams({ callback = null }: { callback?: MsCallback }) {
  return <MicrosoftConnector service="teams" callback={callback} config={CONFIG} renderScope={(p) => <TeamsScope {...p} />} />;
}
