import CrmConnector, { type CrmCallback, type CrmConnectorConfig } from './CrmConnector';

const CONFIG: CrmConnectorConfig = {
  service: 'salesforce',
  title: 'Salesforce',
  eyebrow: 'Read-only · Privacy-first CRM',
  blurb: 'Bring accounts, opportunities, leads, cases, and non-PII contact metadata from Salesforce into searchable intelligence. Nothing in Salesforce is ever changed.',
  signInLabel: 'Connect Salesforce',
  signInBlurb: 'Approve read-only OAuth access to your Salesforce org. Only login.salesforce.com or test.salesforce.com is used, and you pick the objects to sync next.',
  setupTitle: 'Connect your Salesforce Connected App',
  setupBlurb: 'Create a Salesforce Connected App (or External Client App) once and paste its Consumer Key and Secret below.',
  setupSteps: [
    'In Salesforce Setup → App Manager, create a New Connected App and enable OAuth Settings.',
    'Paste the Consumer Key (Client ID) and Consumer Secret below, and pick Production or Sandbox.',
  ],
  scopesLabel: 'api refresh_token',
  optionKind: 'salesforce_env',
  allowedObjects: [
    { id: 'Account', label: 'Account', hint: 'Company name, type, owner, annual revenue' },
    { id: 'Contact', label: 'Contact', hint: 'Job title, department, account (no email/phone)' },
    { id: 'Opportunity', label: 'Opportunity', hint: 'Deal name, stage, owner, amount, excerpt' },
    { id: 'Lead', label: 'Lead', hint: 'Company, title, status, revenue (no PII)' },
    { id: 'Case', label: 'Case', hint: 'Subject, status, owner, description excerpt' },
  ],
};

export default function SalesforceConnector({ callback = null }: { callback?: CrmCallback }) {
  return <CrmConnector config={CONFIG} callback={callback} />;
}
