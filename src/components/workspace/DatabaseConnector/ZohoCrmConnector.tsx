import CrmConnector, { type CrmCallback, type CrmConnectorConfig } from './CrmConnector';

const CONFIG: CrmConnectorConfig = {
  service: 'zohocrm',
  title: 'Zoho CRM',
  eyebrow: 'Read-only · Privacy-first CRM',
  blurb: 'Sync Zoho CRM accounts, deals, leads, and non-PII contact roles from your regional Zoho data centre. Nothing in Zoho CRM is ever modified.',
  signInLabel: 'Connect Zoho CRM',
  signInBlurb: 'Approve read-only ZohoCRM.modules.READ access through your selected Zoho data centre.',
  setupTitle: 'Connect your Zoho CRM OAuth client',
  setupBlurb: 'Register a Server-based Application in the Zoho API Console and paste its Client ID and Client Secret below.',
  setupSteps: [
    'Open api-console.zoho.com and create a Server-based Application.',
    'Choose the Zoho data centre matching your organization and paste the Client ID and Secret.',
  ],
  scopesLabel: 'ZohoCRM.modules.READ',
  optionKind: 'zoho_dc',
  allowedObjects: [
    { id: 'Accounts', label: 'Accounts', hint: 'Account name, type, owner, annual revenue' },
    { id: 'Contacts', label: 'Contacts', hint: 'Title, department, account (no email/phone)' },
    { id: 'Deals', label: 'Deals', hint: 'Deal name, stage, owner, amount, excerpt' },
    { id: 'Leads', label: 'Leads', hint: 'Company, designation, status (no PII)' },
  ],
};

export default function ZohoCrmConnector({ callback = null }: { callback?: CrmCallback }) {
  return <CrmConnector config={CONFIG} callback={callback} />;
}
