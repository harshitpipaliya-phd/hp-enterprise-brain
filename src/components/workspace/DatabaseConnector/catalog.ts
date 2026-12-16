/** Connector catalogue. `implemented` entries are backed by real backend code; everything else is `planned` and never offered as functional. */
export type CatalogStatus = 'implemented' | 'planned';
export type CatalogOpen = 'file' | 'database' | 'drive' | 'sharepoint' | 'outlook';
export type CategoryId = 'knowledge' | 'databases' | 'communication' | 'business' | 'hrms' | 'work' | 'external' | 'custom';
export interface CatalogItem {
  id: string; name: string; category: CategoryId; description: string; status: CatalogStatus;
  capabilities: string[]; opens?: CatalogOpen; driver?: string;
}

export const CATEGORIES: Array<{ id: CategoryId; label: string }> = [
  { id: 'knowledge', label: 'Knowledge & Documents' }, { id: 'databases', label: 'Databases' },
  { id: 'communication', label: 'Communication' }, { id: 'business', label: 'Business Applications' },
  { id: 'hrms', label: 'People & HRMS' }, { id: 'work', label: 'Work & Projects' },
  { id: 'external', label: 'External Intelligence' }, { id: 'custom', label: 'Custom Integrations' },
];

const sql = (id: string, name: string, description: string, extra: string[] = []): CatalogItem => ({
  id, name, category: 'databases', status: 'implemented', opens: 'database', driver: id, description,
  capabilities: extra.length ? extra : ['Read-only', 'Org mapping'],
});

export const CATALOG: CatalogItem[] = [
  { id: 'file', name: 'File upload', category: 'knowledge', status: 'implemented', opens: 'file',
    description: 'Upload CSV, Excel, PDF or documents and import them.', capabilities: ['Preview', 'Column mapping'] },
  { id: 'gdrive', name: 'Google Drive', category: 'knowledge', status: 'implemented', opens: 'drive',
    description: 'Read one Google Drive folder of documents, read-only.', capabilities: ['Docs & Sheets text', 'Read-only'] },
  { id: 'sharepoint', name: 'SharePoint', category: 'knowledge', status: 'implemented', opens: 'sharepoint',
    description: 'Read one SharePoint library or folder of documents, read-only.', capabilities: ['Text files', 'Read-only'] },
  { id: 'outlook', name: 'Outlook', category: 'communication', status: 'implemented', opens: 'outlook',
    description: 'Read the mail folders and calendar you choose, read-only.', capabilities: ['Mail & calendar', 'Read-only'] },
  sql('mysql', 'MySQL', 'Import one organization from your MySQL database, read-only.'),
  sql('mariadb', 'MariaDB', 'Import one organization from your MariaDB database, read-only.'),
  sql('pgsql', 'PostgreSQL', 'Import one organization from your PostgreSQL database, read-only.'),
  sql('sqlsrv', 'SQL Server', 'Import one organization from Microsoft SQL Server, read-only.'),
];

/** Shown as plain text, not cards, so the page stays simple. None of these exist yet. */
export const COMING_SOON = ['OneDrive', 'Gmail', 'Slack', 'Salesforce', 'REST API'];

export function filterCatalog(items: CatalogItem[], query: string, category: CategoryId | 'all', status: 'all' | CatalogStatus): CatalogItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((i) =>
    (category === 'all' || i.category === category) && (status === 'all' || i.status === status) &&
    (!q || `${i.name} ${i.description} ${i.capabilities.join(' ')}`.toLowerCase().includes(q)));
}
