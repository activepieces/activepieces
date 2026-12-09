import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const acknowledgeIncidentAction = incidentAction({
  name: 'acknowledge_incident',
  displayName: 'Acknowledge Incident',
  description: 'Mark an ongoing incident as seen, which stops further alerts',
  aiDescription:
    'Acknowledges one ongoing Better Stack incident and pauses its escalation. Fails with a clear message when the incident is already acknowledged or resolved, or is not confirmed yet, so a retry after success fails.',
  verb: 'acknowledge',
  byField: 'acknowledged_by',
  byName: 'Acknowledged By',
});

export const resolveIncidentAction = incidentAction({
  name: 'resolve_incident',
  displayName: 'Resolve Incident',
  description: 'Close an ongoing incident',
  aiDescription:
    'Resolves one ongoing Better Stack incident; the people who were alerted get a resolved notification. Fails with a clear message when the incident is already resolved or is not confirmed yet, so a retry after success fails.',
  verb: 'resolve',
  byField: 'resolved_by',
  byName: 'Resolved By',
});

function incidentAction({
  name,
  displayName,
  description,
  aiDescription,
  verb,
  byField,
  byName,
}: {
  name: string;
  displayName: string;
  description: string;
  aiDescription: string;
  verb: string;
  byField: string;
  byName: string;
}) {
  return createAction({
    auth: betterStackAuth,
    name,
    displayName,
    description,
    audience: 'both',
    classification: 'WRITE',
    aiMetadata: { description: aiDescription, idempotent: false },
    props: {
      incidentId: betterStackProps.incidentId({ description: `The incident to ${verb}.` }),
      by: Property.ShortText({
        displayName: byName,
        description: 'The e-mail of a team member, or any name to credit. Leave empty and Better Stack records it as API.',
        required: false,
      }),
    },
    async run({ auth, propsValue }) {
      const incidentId = betterStackApi.text(propsValue.incidentId);
      if (incidentId === undefined) {
        throw new Error('Incident ID is required.');
      }
      return betterStackApi.one({
        token: auth.secret_text,
        method: HttpMethod.POST,
        path: `${betterStackApi.PATHS.incidents}/${encodeURIComponent(incidentId)}/${verb}`,
        body: betterStackApi.defined({ [byField]: betterStackApi.text(propsValue.by) }),
      });
    },
  });
}
