import { Scale } from 'lucide-react';
import { ExternalIntelConnector } from './ExternalIntelShared';

/** SEBI official RSS feeds connector screen (catalog_id: 'sebi'). */
export default function SebiConnector() {
  return <ExternalIntelConnector service="sebi" icon={<Scale size={30} aria-hidden />} />;
}
