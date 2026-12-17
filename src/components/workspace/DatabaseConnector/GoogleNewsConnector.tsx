import { Newspaper } from 'lucide-react';
import { ExternalIntelConnector } from './ExternalIntelShared';

/** Google News public RSS connector screen (catalog_id: 'gnews'). */
export default function GoogleNewsConnector() {
  return <ExternalIntelConnector service="gnews" icon={<Newspaper size={30} aria-hidden />} />;
}
