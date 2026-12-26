import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const getIncidentAction = createAction({
  auth: betterStackAuth,
  name: 'get_incident',
  displayName: 'Get Incident',
  description: 'Get the details of an incident',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Returns one Better Stack incident by ID: its cause, status, start, acknowledge and resolve times, who handled it, and the monitor or heartbeat that raised it. Use Find Incidents when the ID is not known.',
    idempotent: true,
  },
  props: {
    incidentId: betterStackProps.incidentId({ description: 'The incident to get.' }),
  },
  async run({ auth, propsValue }) {
    const incidentId = betterStackApi.text(propsValue.incidentId);
    if (incidentId === undefined) {
      throw new Error('Incident ID is required.');
    }
    return betterStackApi.one({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: `${betterStackApi.PATHS.incidents}/${encodeURIComponent(incidentId)}`,
    });
  },
});
