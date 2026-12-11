import { request } from './client.js';

export const riskApi = {
  getGraphNarrative: (tenantId: string, riskId: string) =>
    request(`/risks/${tenantId}/${riskId}/graph-narrative`),
};
