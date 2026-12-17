import { Landmark } from 'lucide-react';
import { ExternalIntelConnector } from './ExternalIntelShared';

/** RBI official RSS feeds connector screen (catalog_id: 'rbi'). */
export default function RbiConnector() {
  return <ExternalIntelConnector service="rbi" icon={<Landmark size={30} aria-hidden />} />;
}
