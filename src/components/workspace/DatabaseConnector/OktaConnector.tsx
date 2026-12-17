import { ShieldCheck } from 'lucide-react';
import { HrIdentityConnector } from './HrIdentityConnector';

/** Okta directory connector screen (catalog_id: 'okta'). */
export default function OktaConnector() {
  return <HrIdentityConnector service="okta" icon={<ShieldCheck size={30} />} />;
}
