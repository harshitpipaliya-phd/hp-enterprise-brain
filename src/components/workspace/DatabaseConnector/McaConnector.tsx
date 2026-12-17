import { Building2 } from 'lucide-react';
import { ExternalIntelConnector } from './ExternalIntelShared';

/** MCA Company Master Data (via data.gov.in) connector screen (catalog_id: 'mca'). */
export default function McaConnector() {
  return <ExternalIntelConnector service="mca" icon={<Building2 size={30} aria-hidden />} />;
}
