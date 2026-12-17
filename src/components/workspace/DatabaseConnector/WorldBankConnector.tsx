import { Globe } from 'lucide-react';
import { ExternalIntelConnector } from './ExternalIntelShared';

/** World Bank Open Data connector screen (catalog_id: 'worldbank'). */
export default function WorldBankConnector() {
  return <ExternalIntelConnector service="worldbank" icon={<Globe size={30} aria-hidden />} />;
}
