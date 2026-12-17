import { KeyRound } from 'lucide-react';
import { HrIdentityConnector, type HrCallback } from './HrIdentityConnector';

/** Microsoft Entra ID directory connector screen (catalog_id: 'entra'). */
export default function EntraConnector({ callback = null }: { callback?: HrCallback }) {
  return <HrIdentityConnector service="entra" icon={<KeyRound size={30} />} callback={callback} />;
}
