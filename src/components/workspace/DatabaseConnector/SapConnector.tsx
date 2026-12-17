import { Database } from 'lucide-react';
import { EnterpriseSystemConnector } from './EnterpriseSystemConnector';

/** SAP OData v2/v4 connector screen (catalog_id: 'sap'). */
export default function SapConnector() {
  return <EnterpriseSystemConnector service="sap" icon={<Database size={18} aria-hidden />} />;
}
