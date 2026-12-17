import { Building2 } from 'lucide-react';
import { HrIdentityConnector } from './HrIdentityConnector';

/** Darwinbox Employee Master connector screen (catalog_id: 'darwinbox'). */
export default function DarwinboxConnector() {
  return <HrIdentityConnector service="darwinbox" icon={<Building2 size={30} />} />;
}
