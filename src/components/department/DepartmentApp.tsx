
import { FolderTree, Plus } from 'lucide-react';
import { HeaderActions, PageHeader } from '../../ui';
import { useState, useEffect, useRef } from 'react';
import type { Organization } from '../../App';
import DepartmentList from './DepartmentList';
import DepartmentCreate from './DepartmentCreate';
import DepartmentEdit from './DepartmentEdit';
import DepartmentDetails from './DepartmentDetails';
import DepartmentArchiveConfirm from './DepartmentArchiveConfirm';
import DepartmentIntelligenceScreen from './intelligence/DepartmentIntelligenceScreen';
import PersonIntelligence from '../workspace/PersonIntelligence';
import { api } from '../../api/department';
import { screenObject, type ScreenObject } from '../../utils/screenContext';

export type DepartmentView = 'list' | 'create' | 'edit' | 'details' | 'archive' | 'intelligence';

/** The last breadcrumb on each sub-screen. `list` never renders one — that view
 *  is DepartmentList, which draws the product header itself. */
const DEPARTMENT_VIEW_LABEL: Record<DepartmentView, string> = {
  list: 'Departments',
  create: 'New department',
  edit: 'Edit department',
  details: 'Department',
  archive: 'Archive department',
  intelligence: 'Department intelligence',
};

export interface Department {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  departmentType: string;
  parentDepartmentId: string | null;
  headId: string | null;
  orgId: string;
  status: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export default function DepartmentApp({
  organization,
  onBack,
  onOpenPeople,
  onExploreInGraph,
  onExploreModuleInGraph,
  onNavigate,
  onObjectChange,
  onOpenChain,
  initialDepartmentId,
}: {
  organization: Organization;
  onBack: () => void;
  onOpenPeople?: (departmentId: string) => void;
  onExploreInGraph?: (label: string, id: string) => void;
  /** Phase 4 Decentralized Knowledge Graph — "View module graph" on the list screen. */
  onExploreModuleInGraph?: () => void;
  /**
   * Which object this screen is currently showing, for the AI Assistant.
   *
   * Reported, not surrendered: `selected` and `viewingPersonId` below stay the
   * only copies. The shell needs one because the Assistant mounts after this
   * component is gone.
   */
  onObjectChange?: (object: ScreenObject | null) => void;
  /**
   * Leaves the Departments area entirely — used by the intelligence screen's
   * blind-spot fixes, each of which routes into the screen that closes it
   * (Ingestion, Signals, Capabilities). Passing the shell's own navigator keeps
   * those buttons pointing at the real screens rather than at dead ends.
   */
  onNavigate?: (view: string) => void;
  /** Opens the Signal Chain view for a signal — passed to the intelligence
   *  screen so "Open case" can land somewhere real instead of a toast. */
  onOpenChain?: (signalId: string) => void;
  /** A department row selected from outside this screen — the Organization
   *  overview's Departments card, currently — that this screen should open
   *  straight into once its own list has loaded. */
  initialDepartmentId?: string | null;
}) {
  const [view, setView] = useState<DepartmentView>('list');
  const [selected, setSelected] = useState<Department | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewingPersonId, setViewingPersonId] = useState<string | null>(null);
  // Consumed once per mount, so a later refresh of `departments` does not
  // yank the reader back to this row after they have navigated elsewhere.
  const consumedInitialDepartmentId = useRef(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listDepartments(organization.tenantId, organization.id);
      setDepartments(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [organization.tenantId, organization.id]);

  /*
    OPEN STRAIGHT INTO THE ROW THE ORGANIZATION OVERVIEW ASKED FOR.

    Fires once the list has real rows to search, and only once per mount —
    the ref guard is what keeps a later `load()` (the refresh button, or a
    department created elsewhere) from re-triggering this and yanking the
    reader back to a row they have since navigated away from. A department id
    that does not match anything in this organization's list is left alone:
    the screen opens on its ordinary list rather than a blank intelligence
    screen for an id that turned out not to exist.
  */
  useEffect(() => {
    if (consumedInitialDepartmentId.current || !initialDepartmentId || departments.length === 0) return;

    consumedInitialDepartmentId.current = true;

    const match = departments.find((d) => d.id === initialDepartmentId);
    if (match) navigate('intelligence', match);
  }, [departments, initialDepartmentId]);

  /*
    REPORT WHICH OBJECT IS ON SCREEN, FOR THE AI ASSISTANT.

    THE NESTED PERSON WINS, AND THAT IS THE WHOLE REASON THIS IS AN EFFECT
    RATHER THAN A CALL INSIDE navigate(). Opening a member of a department from
    the intelligence screen goes through setViewingPersonId, which navigate()
    never sees — so a report wired into navigate() alone would still be naming
    the department while the reader is looking at a person. Deriving it from the
    same two pieces of state that decide what renders keeps the two in step.

    No null on unmount: clearing belongs to the shell, which knows where the
    user went. See navigate() in App.tsx.
  */
  useEffect(() => {
    if (!onObjectChange) return;

    if (viewingPersonId) {
      onObjectChange(screenObject('person-profile', viewingPersonId));
      return;
    }

    // A department is the subject only while one of its own screens is open.
    // On the list the screen is about the structure, not about whichever unit
    // was last opened.
    onObjectChange(view === 'intelligence' || view === 'details'
      ? screenObject('department-profile', selected?.id)
      : null);
  }, [onObjectChange, view, selected, viewingPersonId]);

  /*
    THE ACADEMIC STRUCTURE IS NO LONGER A SEPARATE PAGE.

    This component used to REPLACE the Departments screen with a standalone
    "Academic structure" page whenever the HR system held no units — so on Lions
    the departments view was unreachable, and the school's organizational
    structure and its dataset dimensions could never be seen together.

    Both now live on one screen, in a deliberate order: the four teaching
    sections first as the organizational structure, and the academic dimensions
    below them as supporting detail. DepartmentList owns that composition (see
    AcademicSectionView); nothing is dropped and nothing is duplicated.
  */
  const navigate = (v: DepartmentView, dept?: Department) => {
    setSelected(dept ?? null);
    setViewingPersonId(null);
    setView(v);
  };

  return (
    <div style={{ fontFamily: 'var(--sans)', maxWidth: 1320, margin: '0 auto', padding: view === 'list' ? 0 : 24 }}>
      {/*
        ONE HEADER PER SCREEN.

        Two of the views below already carry the product header themselves —
        `list` is DepartmentList and `intelligence` is DepartmentIntelligence —
        so this one stands down for those. The remaining sub-screens (create,
        edit, details, archive) open with a form and no title of their own, and
        this is the header that names where they are.
      */}
      {view !== 'list' && view !== 'intelligence' && (
        <PageHeader
          variant="detail"
          icon={<FolderTree />}
          title="Departments"
          description={`How ${organization.name} is structured.`}
          back={{ label: 'Departments', onClick: () => navigate('list') }}
          breadcrumbs={[
            { label: organization.name },
            { label: 'Departments', onClick: () => navigate('list') },
            { label: DEPARTMENT_VIEW_LABEL[view] },
          ]}
          actions={(
            <HeaderActions>
              <button type="button" className="u-btn u-btn-primary" onClick={() => navigate('create')}>
                <Plus size={15} aria-hidden="true" /> Add Department
              </button>
            </HeaderActions>
          )}
        />
      )}
      {error && <div style={{ color: 'red' }}>{error}</div>}
      {view === 'list' && (
        <DepartmentList
          organization={organization}
          departments={departments}
          loading={loading}
          onSelect={(dept) => navigate('intelligence', dept)}
          onOpenPeople={(dept) => onOpenPeople?.(dept.id)}
          onCreate={() => navigate('create')}
          onRefresh={load}
          onBack={onBack}
          onExploreModuleInGraph={onExploreModuleInGraph}
        />
      )}
      {view === 'intelligence' && selected && viewingPersonId && (
        <PersonIntelligence
          tenantId={organization.tenantId}
          personId={viewingPersonId}
          onBack={() => setViewingPersonId(null)}
          backLabel={`Back to ${selected.name}`}
          onExploreInGraph={onExploreInGraph}
          onNavigate={onNavigate}
        />
      )}
      {/*
        THE ACTION ROW IS GONE FROM HERE.

        Explore-in-graph, Edit and Refresh now live in the intelligence screen's
        own organization band, where they sit beside the organization they act
        on. A second floating row above the page put four unlabelled controls in
        the reader's eyeline before the verdict they came for. Archive and the
        raw-details view stay reachable from the list, which is where a
        destructive action belongs.
      */}
      {view === 'intelligence' && selected && !viewingPersonId && (
        <DepartmentIntelligenceScreen
          tenantId={organization.tenantId}
          departmentId={selected.id}
          onBack={() => navigate('list')}
          onOpenPerson={setViewingPersonId}
          onEdit={() => navigate('edit', selected)}
          onExploreInGraph={
            onExploreInGraph ? () => onExploreInGraph('Department', selected.id) : undefined
          }
          /* A blind spot the reader cannot act on is a complaint, not a finding.
             Each fix routes into the real screen that closes it. */
          onNavigate={(route) => {
            if (route === 'people') { onOpenPeople?.(selected.id); return; }
            onNavigate?.(route);
          }}
          onOpenChain={onOpenChain}
        />
      )}
      {view === 'create' && (
        <DepartmentCreate
          tenantId={organization.tenantId}
          orgId={organization.id}
          organizationName={organization.name}
          onCreated={() => { navigate('list'); load(); }}
          onCancel={() => navigate('list')}
        />
      )}
      {view === 'edit' && selected && (
        <DepartmentEdit
          department={selected}
          onUpdated={(dept) => { navigate('details', dept); load(); }}
          onCancel={() => navigate('details', selected)}
        />
      )}
      {view === 'details' && selected && (
        <DepartmentDetails
          department={selected}
          onEdit={() => navigate('edit', selected)}
          onArchive={() => navigate('archive', selected)}
          onBack={() => navigate('list')}
        />
      )}
      {view === 'archive' && selected && (
        <DepartmentArchiveConfirm
          department={selected}
          onArchived={() => { navigate('list'); load(); }}
          onCancel={() => navigate('details', selected)}
        />
      )}
    </div>
  );
}
