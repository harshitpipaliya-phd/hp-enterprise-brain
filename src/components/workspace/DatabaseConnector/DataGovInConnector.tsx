import { Landmark } from 'lucide-react';
import { ExternalIntelConnector } from './ExternalIntelShared';

/** data.gov.in Open Government Data connector screen (catalog_id: 'datagovin'). */
export default function DataGovInConnector() {
  return <ExternalIntelConnector service="datagovin" icon={<Landmark size={30} aria-hidden />} />;
}
