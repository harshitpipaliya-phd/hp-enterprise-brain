import { useEffect, useRef, useState } from 'react';
import { Building2, ChevronRight, Folder, Library, Search, ShieldCheck } from 'lucide-react';
import { microsoftApi, type MsDrive, type MsFolder, type MsSite } from '../../../api/microsoft';
import MicrosoftConnector, { type MsConfig, type MsScopeProps } from './MicrosoftConnector';
import type { MsCallback } from './useMicrosoft';
import { tilt } from './tilt';

const SEARCH_DEBOUNCE_MS = 350;

const CONFIG: MsConfig = {
  title: 'SharePoint', Icon: Building2, eyebrow: 'Read-only · You pick the library', itemsLabel: 'Files indexed',
  blurb: 'Turn the documents, policies and shared knowledge in one SharePoint library or folder into searchable intelligence. Nothing in SharePoint is ever changed.',
  signInBlurb: 'You will sign in with Microsoft and allow read-only access. Nothing is changed in SharePoint, and you choose the site, library and folder next.',
  permissions: 'Sites.Read.All, Files.Read.All, User.Read and offline_access (all read-only)',
  scopeStepHint: 'Pick a library or folder', disconnectNote: 'Files already imported stay in the Brain.',
  aside: [
    { title: 'What gets imported', Icon: Library, items: [
      'One row per file in the library or folder you choose',
      'Text files are read in full, up to a short excerpt',
      'Word, Excel, PowerPoint and PDF files are indexed by name and details only in this version',
      'Files removed in SharePoint are not removed from the Brain',
    ] },
    { title: 'Safety', Icon: ShieldCheck, items: [
      'Read-only access. Nothing in SharePoint is changed',
      'Your sign-in is encrypted and can be removed any time',
      'Only this organization can see the imported files',
      'Sync runs only when you press Sync now',
    ] },
  ],
};

type Row = { id: string; name: string; hint?: string };

/** Search sites, pick a document library, optionally browse into a folder, then save that scope. */
function SharePointScope({ busy, act, onSaved, onCancel }: MsScopeProps) {
  const [term, setTerm] = useState('');
  const [sites, setSites] = useState<MsSite[] | null>(null);
  const [site, setSite] = useState<MsSite | null>(null);
  const [drives, setDrives] = useState<MsDrive[] | null>(null);
  const [drive, setDrive] = useState<MsDrive | null>(null);
  const [trail, setTrail] = useState<MsFolder[]>([]);
  const [folders, setFolders] = useState<MsFolder[] | null>(null);
  const seq = useRef(0);
  const q = term.trim();

  // Debounced site search; stale responses are ignored.
  useEffect(() => {
    if (site) return;
    if (q.length < 2) { setSites(null); return; }
    const mine = ++seq.current;
    const t = setTimeout(() => void act('sites', async () => {
      const r = await microsoftApi.sites(q);
      if (mine === seq.current) setSites(r.sites ?? []);
    }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [q, site]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickSite = (s: MsSite) => { setSite(s); setDrive(null); setDrives(null); setTrail([]); setFolders(null);
    void act('drives', async () => { setDrives((await microsoftApi.drives(s.id)).drives ?? []); }); };
  const loadFolders = (d: MsDrive, parent?: string) => { setFolders(null); void act('folders', async () => { setFolders((await microsoftApi.folders(d.id, parent)).folders ?? []); }); };
  const pickDrive = (d: MsDrive) => { setDrive(d); setTrail([]); loadFolders(d); };
  const enter = (f: MsFolder) => { if (!drive) return; setTrail((t) => [...t, f]); loadFolders(drive, f.id); };
  const jumpTo = (i: number) => { if (!drive) return; const next = trail.slice(0, i); setTrail(next); loadFolders(drive, next.length ? next[next.length - 1].id : undefined); };
  const reset = () => { setSite(null); setDrive(null); setDrives(null); setTrail([]); setFolders(null); };
  const backToLibraries = () => { setDrive(null); setTrail([]); setFolders(null); };

  const last = trail[trail.length - 1];
  const save = () => {
    if (!site || !drive) return;
    void act('scope', async () => {
      onSaved(await microsoftApi.setSharePointScope({
        site_id: site.id, site_name: site.name, drive_id: drive.id, drive_name: drive.name,
        ...(last ? { folder_id: last.id, folder_name: last.name, folder_path: last.path } : {}),
      }));
    });
  };

  const list = (rows: Row[] | null, onOpen: (id: string) => void, empty: string, verb: string) => {
    if (rows === null) return <div className="gd-tiles" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="dbc-skeleton gd-tile-skel" />)}</div>;
    if (rows.length === 0) return <p className="dbc-muted">{empty}</p>;
    return (
      <ul className="gd-tiles">
        {rows.map((r, i) => (
          <li key={r.id} className="gd-tile" style={{ ['--i' as string]: i }} {...tilt}>
            <button type="button" className="gd-open" onClick={() => onOpen(r.id)} aria-label={`${verb} ${r.name}`}>
              <span className="gd-tile-icon">{verb === 'Open site' ? <Building2 size={22} aria-hidden /> : verb === 'Open library' ? <Library size={22} aria-hidden /> : <Folder size={22} aria-hidden />}</span>
              <span className="gd-tile-name">{r.name}</span>
              {r.hint && <small className="ms-tile-hint">{r.hint}</small>}
            </button>
          </li>
        ))}
      </ul>
    );
  };

  const level = !site ? 'sites' : !drive ? 'drives' : 'folders';
  return (
    <div className="gd-card gd-browser" role="group" aria-label="Choose a SharePoint scope">
      <div className="gd-browser-top">
        <nav className="gd-crumbs" aria-label="Scope path">
          <button type="button" onClick={reset}>Sites</button>
          {site && <span><ChevronRight size={13} aria-hidden /><button type="button" onClick={backToLibraries}>{site.name}</button></span>}
          {drive && <span><ChevronRight size={13} aria-hidden /><button type="button" onClick={() => jumpTo(0)}>{drive.name}</button></span>}
          {trail.map((f, i) => <span key={f.id}><ChevronRight size={13} aria-hidden /><button type="button" onClick={() => jumpTo(i + 1)}>{f.name}</button></span>)}
        </nav>
        {level === 'sites' && (
          <label className="gd-find"><Search size={14} aria-hidden /><input type="search" placeholder="Search sites by name" aria-label="Search SharePoint sites" value={term} onChange={(e) => setTerm(e.target.value)} /></label>
        )}
      </div>

      {level === 'sites' && (
        <>
          {q.length < 2 && <p className="dbc-muted">Type at least 2 characters to search your SharePoint sites.</p>}
          {q.length >= 2 && sites === null && list(null, () => undefined, '', '')}
          {q.length >= 2 && sites !== null && list(sites.map((s) => ({ id: s.id, name: s.name, hint: s.web_url })), (id) => { const s = sites.find((x) => x.id === id); if (s) pickSite(s); }, `No site matches “${q}”.`, 'Open site')}
        </>
      )}
      {level === 'drives' && (<><p className="dbc-muted">Choose a document library in {site?.name}.</p>{list((drives ?? null) && drives!.map((d) => ({ id: d.id, name: d.name })), (id) => { const d = drives?.find((x) => x.id === id); if (d) pickDrive(d); }, 'This site has no document libraries you can read.', 'Open library')}</>)}
      {level === 'folders' && (
        <>
          <p className="dbc-muted">Optional: open a folder to limit the import to it, or use the whole library.</p>
          {list(folders && folders.map((f) => ({ id: f.id, name: f.name })), (id) => { const f = folders?.find((x) => x.id === id); if (f) enter(f); }, 'No sub-folders here.', 'Open folder')}
        </>
      )}

      <div className="dbc-actions">
        {level === 'folders' && drive && (
          <button type="button" className="dbc-btn dbc-btn-glow" data-variant="primary" onClick={save} disabled={busy === 'scope'}>
            {busy === 'scope' ? 'Saving…' : 'Use this scope'}
          </button>
        )}
        {level === 'folders' && <button type="button" className="dbc-btn" onClick={backToLibraries}>Back to libraries</button>}
        <button type="button" className="dbc-btn" onClick={onCancel}>Cancel</button>
      </div>
      {level === 'folders' && drive && site && (
        <small className="ms-note">Will read: {[site.name, drive.name, last?.path || last?.name].filter(Boolean).join(' › ')}</small>
      )}
    </div>
  );
}

export default function SharePoint({ callback = null }: { callback?: MsCallback }) {
  return <MicrosoftConnector service="sharepoint" callback={callback} config={CONFIG} renderScope={(p) => <SharePointScope {...p} />} />;
}
