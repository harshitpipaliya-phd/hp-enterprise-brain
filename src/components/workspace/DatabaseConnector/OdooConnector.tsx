import { Layers } from 'lucide-react';
import { EnterpriseSystemConnector } from './EnterpriseSystemConnector';

/** Odoo JSON-RPC connector screen (catalog_id: 'odoo'). */
export default function OdooConnector() {
  return <EnterpriseSystemConnector service="odoo" icon={<Layers size={18} aria-hidden />} />;
}
