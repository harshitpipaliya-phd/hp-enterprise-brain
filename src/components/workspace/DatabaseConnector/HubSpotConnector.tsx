import CrmConnector, { type CrmCallback, type CrmConnectorConfig } from './CrmConnector';

const CONFIG: CrmConnectorConfig = {
  service: 'hubspot',
  title: 'HubSpot',
  eyebrow: 'Read-only · Privacy-first CRM',
  blurb: 'Sync HubSpot companies, deals, tickets, and non-PII contact roles into searchable intelligence. Nothing in your HubSpot portal is ever modified.',
  signInLabel: 'Connect HubSpot',
  signInBlurb: 'Approve read-only HubSpot OAuth scopes via app.hubspot.com. Choose which CRM objects to sync after connecting.',
  setupTitle: 'Connect your HubSpot app',
  setupBlurb: 'Create a HubSpot app in your developer account and paste its Client ID and Client Secret below.',
  setupSteps: [
    'In your HubSpot Developer account, create an app and open Auth settings.',
    'Paste the Client ID and Client Secret below. Secrets are encrypted per organization.',
  ],
  scopesLabel: 'crm.objects.companies.read crm.objects.contacts.read crm.objects.deals.read tickets',
  allowedObjects: [
    { id: 'companies', label: 'Companies', hint: 'Company name, lifecycle stage, revenue' },
    { id: 'contacts', label: 'Contacts', hint: 'Job title and lifecycle stage (no email/phone)' },
    { id: 'deals', label: 'Deals', hint: 'Deal name, stage, owner, amount, excerpt' },
    { id: 'tickets', label: 'Tickets', hint: 'Subject, pipeline stage, owner, excerpt' },
  ],
};

export default function HubSpotConnector({ callback = null }: { callback?: CrmCallback }) {
  return <CrmConnector config={CONFIG} callback={callback} />;
}
