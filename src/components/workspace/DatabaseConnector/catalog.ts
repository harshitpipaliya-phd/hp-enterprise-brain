/** Connector catalogue. `implemented` entries are backed by real backend code; everything else is `planned` ("Coming soon") and never offered as functional. */
export type CatalogStatus = 'implemented' | 'planned';
export type CatalogOpen =
  | 'file' | 'database' | 'drive' | 'sharepoint' | 'outlook' | 'gmail' | 'gcalendar' | 'onedrive' | 'teams' | 'slack' | 'rest'
  | 's3' | 'localfs' | 'notion' | 'confluence' | 'jira'
  | 'salesforce' | 'hubspot' | 'zohocrm'
  | 'sap' | 'odoo' | 'servicenow'
  | 'workday' | 'darwinbox' | 'okta' | 'entra'
  | 'snowflake' | 'bigquery' | 'powerbi' | 'tableau'
  | 'catalog' | 'lineage' | 'github'
  | 'gsearch' | 'gnews' | 'worldbank' | 'datagovin' | 'mca' | 'rbi' | 'sebi';
export type CategoryId = 'knowledge' | 'communication' | 'databases' | 'business' | 'hrms' | 'work' | 'data' | 'identity' | 'external';
export type Priority = 'P0' | 'P1' | 'P2' | 'P3';
export interface CatalogItem {
  id: string; name: string; category: CategoryId; description: string; status: CatalogStatus;
  capabilities: string[]; opens?: CatalogOpen; driver?: string; priority?: Priority;
}

/** The "Connector type" dropdown: one entry per kind of source. */
export const CATEGORIES: Array<{ id: CategoryId; label: string }> = [
  { id: 'knowledge', label: 'Documents & Knowledge' }, { id: 'communication', label: 'Email & Communication' },
  { id: 'databases', label: 'Databases & APIs' }, { id: 'business', label: 'CRM & Sales' },
  { id: 'hrms', label: 'ERP & HR' }, { id: 'work', label: 'Projects & Engineering' },
  { id: 'data', label: 'Data & Analytics' }, { id: 'identity', label: 'Identity & Governance' },
  { id: 'external', label: 'External Intelligence' },
];

const sql = (id: string, name: string, description: string, extra: string[] = []): CatalogItem => ({
  id, name, category: 'databases', status: 'implemented', opens: 'database', driver: id, priority: 'P0', description,
  capabilities: extra.length ? extra : ['Read-only', 'Org mapping'],
});

const ready = (
  id: CatalogOpen, name: string, category: CategoryId, priority: Priority, description: string, capabilities: string[],
): CatalogItem => ({ id, name, category, status: 'implemented', opens: id, priority, description, capabilities });

export const CATALOG: CatalogItem[] = [
  // Documents & Knowledge
  { id: 'file', name: 'File upload', category: 'knowledge', status: 'implemented', opens: 'file', priority: 'P0',
    description: 'Upload CSV, Excel, PDF or documents and import them.', capabilities: ['Preview', 'Column mapping'] },
  { id: 'gdrive', name: 'Google Drive', category: 'knowledge', status: 'implemented', opens: 'drive', priority: 'P0',
    description: 'Read one Google Drive folder of documents, read-only.', capabilities: ['Docs & Sheets text', 'Read-only'] },
  { id: 'sharepoint', name: 'SharePoint', category: 'knowledge', status: 'implemented', opens: 'sharepoint', priority: 'P0',
    description: 'Read one SharePoint library or folder of documents, read-only.', capabilities: ['Text files', 'Read-only'] },
  { id: 'onedrive', name: 'OneDrive', category: 'knowledge', status: 'implemented', opens: 'onedrive', priority: 'P0',
    description: 'Read a OneDrive folder of documents, read-only.', capabilities: ['Text files', 'Read-only'] },
  ready('s3', 'Amazon S3', 'knowledge', 'P0', 'Read documents from an S3 bucket or compatible object store, read-only.', ['SigV4', 'Read-only']),
  ready('localfs', 'Local File System', 'knowledge', 'P0', 'Ingest documents from an admin-allowed server folder.', ['Allow-listed roots', 'Read-only']),
  ready('notion', 'Notion', 'knowledge', 'P1', 'Read shared Notion pages and databases, read-only.', ['Pages & DBs', 'Read-only']),
  ready('confluence', 'Confluence', 'knowledge', 'P1', 'Read Confluence Cloud spaces and pages via OAuth 2.0, read-only.', ['Spaces', 'Read-only']),
  // Email & Communication
  { id: 'gmail', name: 'Gmail', category: 'communication', status: 'implemented', opens: 'gmail', priority: 'P0',
    description: 'Read the Gmail labels you choose, read-only.', capabilities: ['Mail', 'Read-only'] },
  { id: 'gcalendar', name: 'Google Calendar', category: 'communication', status: 'implemented', opens: 'gcalendar', priority: 'P0',
    description: 'Read the calendars you choose, read-only.', capabilities: ['Events', 'Read-only'] },
  { id: 'outlook', name: 'Outlook', category: 'communication', status: 'implemented', opens: 'outlook', priority: 'P0',
    description: 'Read the mail folders and calendar you choose, read-only.', capabilities: ['Mail & calendar', 'Read-only'] },
  { id: 'teams', name: 'Microsoft Teams', category: 'communication', status: 'implemented', opens: 'teams', priority: 'P0',
    description: 'Read the team channels you choose, read-only.', capabilities: ['Channel messages', 'Read-only'] },
  { id: 'slack', name: 'Slack', category: 'communication', status: 'implemented', opens: 'slack', priority: 'P0',
    description: 'Read the public channels you choose, read-only.', capabilities: ['Channel messages', 'Read-only'] },
  // Databases & APIs
  sql('mysql', 'MySQL', 'Import one organization from your MySQL database, read-only.'),
  sql('mariadb', 'MariaDB', 'Import one organization from your MariaDB database, read-only.'),
  sql('pgsql', 'PostgreSQL', 'Import one organization from your PostgreSQL database, read-only.'),
  sql('sqlsrv', 'SQL Server', 'Import one organization from Microsoft SQL Server, read-only.'),
  { id: 'rest', name: 'REST API & Webhooks', category: 'databases', status: 'implemented', opens: 'rest', priority: 'P0',
    description: 'Pull records from any REST API, or receive signed webhook events.', capabilities: ['Read-only GET', 'Signed webhooks'] },
  // CRM & Sales
  ready('salesforce', 'Salesforce', 'business', 'P1', 'Read normalized Salesforce objects via SOQL, read-only.', ['OAuth 2.0', 'Read-only']),
  ready('hubspot', 'HubSpot', 'business', 'P1', 'Read companies, contacts, deals and tickets via CRM v3, read-only.', ['OAuth 2.0', 'Read-only']),
  ready('zohocrm', 'Zoho CRM', 'business', 'P1', 'Read Accounts, Contacts, Deals and Leads across Zoho data centers.', ['OAuth 2.0', 'Read-only']),
  // ERP & HR
  ready('sap', 'SAP', 'hrms', 'P1', 'Read SAP Gateway / S/4HANA OData entity sets, read-only.', ['OData v2/v4', 'Read-only']),
  ready('odoo', 'Odoo', 'hrms', 'P1', 'Read allow-listed Odoo models via JSON-RPC search_read.', ['JSON-RPC', 'Read-only']),
  ready('workday', 'Workday', 'hrms', 'P1', 'Import minimal workforce fields from a Workday RaaS JSON report.', ['RaaS JSON', 'Privacy-first']),
  ready('darwinbox', 'Darwinbox', 'hrms', 'P1', 'Import minimal workforce fields from Darwinbox employee master.', ['Privacy-first', 'Read-only']),
  // Projects & Engineering
  ready('jira', 'Jira', 'work', 'P1', 'Read Jira Cloud projects and issues via OAuth 2.0 and JQL.', ['JQL', 'Read-only']),
  ready('github', 'GitHub', 'work', 'P2', 'Read repository README, issues, pull requests and releases.', ['Fine-grained PAT', 'Read-only']),
  ready('servicenow', 'ServiceNow', 'work', 'P2', 'Read allow-listed ServiceNow operational tables via Table API.', ['Table API', 'Read-only']),
  // Data & Analytics
  ready('snowflake', 'Snowflake', 'data', 'P2', 'Run read-only SELECT syncs on Snowflake tables/views via SQL API v2.', ['SQL API v2', 'SELECT-only']),
  ready('bigquery', 'BigQuery', 'data', 'P2', 'Dry-run checked read-only BigQuery queries via service account.', ['Dry-run cap', 'SELECT-only']),
  ready('powerbi', 'Power BI', 'data', 'P2', 'Index Power BI workspaces, reports, datasets and refresh metadata.', ['Metadata only', 'OAuth 2.0']),
  ready('tableau', 'Tableau', 'data', 'P2', 'Index Tableau sites, projects, workbooks, views and data sources.', ['PAT auth', 'Metadata only']),
  ready('catalog', 'Atlan / OpenMetadata', 'data', 'P2', 'Import table, dashboard, pipeline and owner catalog metadata.', ['Metadata only', 'Read-only']),
  ready('lineage', 'dbt / OpenLineage', 'data', 'P2', 'Pull dbt Cloud run/model metadata or receive signed OpenLineage events.', ['dbt Cloud', 'OpenLineage']),
  // Identity & Governance
  ready('entra', 'Microsoft Entra ID', 'identity', 'P2', 'Read minimal directory users and groups via Microsoft Graph.', ['Graph API', 'Privacy-first']),
  ready('okta', 'Okta', 'identity', 'P2', 'Read minimal directory users and groups from Okta.', ['SSWS token', 'Privacy-first']),
  // External Intelligence
  ready('gsearch', 'Google Search', 'external', 'P3', 'Track watch-topics via Google Programmable Search JSON API.', ['Daily cap', 'Public web']),
  ready('gnews', 'Google News', 'external', 'P3', 'Track watch-topics from Google News RSS feeds.', ['RSS', 'Public news']),
  ready('worldbank', 'World Bank Open Data', 'external', 'P3', 'Import economic and development indicators by country.', ['Open API', 'No key']),
  ready('datagovin', 'data.gov.in', 'external', 'P3', 'Query Open Government Data India datasets by resource id.', ['Resource API', 'Public data']),
  ready('mca', 'MCA', 'external', 'P3', 'MCA Company Master Data via data.gov.in (no live MCA21 API).', ['data.gov.in', 'Company master']),
  ready('rbi', 'RBI', 'external', 'P3', 'Monitor RBI press releases, notifications, speeches and publications RSS.', ['Official RSS', 'Public']),
  ready('sebi', 'SEBI', 'external', 'P3', 'Monitor SEBI circulars, press releases and updates RSS feeds.', ['Official RSS', 'Public']),
];

export function filterCatalog(items: CatalogItem[], query: string, category: CategoryId | 'all', status: 'all' | CatalogStatus): CatalogItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((i) =>
    (category === 'all' || i.category === category) && (status === 'all' || i.status === status) &&
    (!q || `${i.name} ${i.description} ${i.capabilities.join(' ')}`.toLowerCase().includes(q)));
}

/** How many connectors each type holds, for the dropdown labels. */
export function countByCategory(items: CatalogItem[]): Record<CategoryId, { total: number; available: number }> {
  const out = Object.fromEntries(CATEGORIES.map((c) => [c.id, { total: 0, available: 0 }])) as Record<CategoryId, { total: number; available: number }>;
  for (const i of items) { out[i.category].total += 1; if (i.status === 'implemented') out[i.category].available += 1; }
  return out;
}
