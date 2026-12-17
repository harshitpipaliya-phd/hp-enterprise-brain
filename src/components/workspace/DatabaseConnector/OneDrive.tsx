import { useEffect, useState } from 'react';
import { ChevronRight, Cloud, Folder, HardDrive, ShieldCheck } from 'lucide-react';
import { microsoftApi } from '../../../api/microsoft';
import MicrosoftConnector, { type MsConfig, type MsScopeProps } from './MicrosoftConnector';
import type { MsCallback } from './useMicrosoft';
import { tilt } from './tilt';

const CONFIG: MsConfig = {
  title: 'OneDrive', Icon: Cloud, eyebrow: 'Read-only · Your own drive', itemsLabel: 'Files indexed',
  blurb: 'Turn the documents in your own OneDrive, or in one folder of it, into searchable intelligence. Nothing in OneDrive is ever changed.',
  signInBlurb: 'You will sign in with Microsoft and allow read-only access to your own OneDrive. Nothing is changed, and you choose the whole drive or one folder next.',
  permissions: 'Files.Read.All, User.Read and offline_access (all read-only; no SharePoint site access is requested)',
  scopeStepHint: 'Pick a folder or the whole drive', disconnectNote: 'Files already imported stay in the Brain.',
  aside: [
    { title: 'What gets imported', Icon: HardDrive, items: [
      'One row per file in your OneDrive, or in the folder you choose',
      'Text files are read in full, up to a short excerpt',
      'Word, Excel, PowerPoint and PDF files are indexed by name and details only in this version',
      'Files removed in OneDrive are not removed from the Brain',
    ] },
    { title: 'Safety', Icon: ShieldCheck, items: [
      'Read-only access to the signed-in account’s own drive',
      'Your sign-in is encrypted and can be removed any time',
      'Only this organization can see the imported files',
      'Sync runs only when you press Sync now',
    ] },
  ],
};

type Crumb = { id: string; name: string };

/** Browse your own drive (breadcrumb), or take the whole drive. */
function OneDriveScope({ busy, act, onSaved, onCancel }: MsScopeProps) {
  const [trail, setTrail] = useState<Crumb[]>([]);
  const [folders, setFolders] = useState<Crumb[] | null>(null);
  const [driveName, setDriveName] = useState('OneDrive');

  const load = (parent?: string) => { setFolders(null); void act('folders', async () => {
    const r = await microsoftApi.oneDriveFolders(parent);
    setDriveName(r.drive?.name || 'OneDrive'); setFolders(r.folders ?? []);
  }); };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const enter = (f: Crumb) => { setTrail((t) => [...t, f]); load(f.id); };
  const jumpTo = (i: number) => { const next = trail.slice(0, i); setTrail(next); load(next.length ? next[next.length - 1].id : undefined); };
  const last = trail[trail.length - 1];
  const path = trail.map((t) => t.name).join('/');
  const save = () => void act('scope', async () => {
    onSaved(await microsoftApi.setOneDriveScope(last ? { folder_id: last.id, folder_name: last.name, folder_path: `/${path}` } : {}));
  });

  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose a OneDrive scope">
      <div className="gd-browser-top">
        <nav className="gd-crumbs" aria-label="Scope path">
          <button type="button" onClick={() => jumpTo(0)}>{driveName}</button>
          {trail.map((f, i) => <span key={f.id}><ChevronRight size={13} aria-hidden /><button type="button" onClick={() => jumpTo(i + 1)}>{f.name}</button></span>)}
        </nav>
      </div>
      <p className="dbc-muted">Optional: open a folder to limit the import to it, or use the whole drive.</p>
      {folders === null && <div className="gd-tiles" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="dbc-skeleton gd-tile-skel" />)}</div>}
      {folders?.length === 0 && <p className="dbc-muted">No sub-folders here.</p>}
      {folders && folders.length > 0 && (
        <ul className="gd-tiles">
          {folders.map((f, i) => (
            <li key={f.id} className="gd-tile" style={{ ['--i' as string]: i }} {...tilt}>
              <button type="button" className="gd-open" onClick={() => enter(f)} aria-label={`Open folder ${f.name}`}>
                <span className="gd-tile-icon"><Folder size={22} aria-hidden /></span>
                <span className="gd-tile-name">{f.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="dbc-actions">
        <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={save} disabled={busy === 'scope'}>
          {busy === 'scope' ? 'Saving…' : last ? 'Use this folder' : 'Use the whole drive'}
        </button>
        <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
      </div>
      <small className="ms-note">Will read: {[driveName, ...trail.map((t) => t.name)].join(' › ')}{last ? '' : ' (everything)'}</small>
    </div>
  );
}

export default function OneDrive({ callback = null }: { callback?: MsCallback }) {
  return <MicrosoftConnector service="onedrive" callback={callback} config={CONFIG} renderScope={(p) => <OneDriveScope {...p} />} />;
}
