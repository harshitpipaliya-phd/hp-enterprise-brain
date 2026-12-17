import { Search } from 'lucide-react';
import { ExternalIntelConnector } from './ExternalIntelShared';

/** Google Programmable Search connector screen (catalog_id: 'gsearch'). */
export default function GoogleSearchConnector() {
  return <ExternalIntelConnector service="gsearch" icon={<Search size={30} aria-hidden />} />;
}
