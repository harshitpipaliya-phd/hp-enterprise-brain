import { Users } from 'lucide-react';
import { HrIdentityConnector } from './HrIdentityConnector';

/** Workday RaaS / REST workforce connector screen (catalog_id: 'workday'). */
export default function WorkdayConnector() {
  return <HrIdentityConnector service="workday" icon={<Users size={30} />} />;
}
