import { ShieldAlert } from 'lucide-react';
import { EnterpriseSystemConnector } from './EnterpriseSystemConnector';

/** ServiceNow Table API connector screen (catalog_id: 'servicenow'). */
export default function ServiceNowConnector() {
  return <EnterpriseSystemConnector service="servicenow" icon={<ShieldAlert size={18} aria-hidden />} />;
}
