import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const createIncidentAction = createAction({
  auth: betterStackAuth,
  name: 'create_incident',
  displayName: 'Create Incident',
  description: 'Open an incident by hand and alert the person on call',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Opens a manual incident in Better Stack and alerts the person on call through the chosen channels or an escalation policy. Needs a one-line summary and the e-mail of the person reporting it. Each call opens a new incident and may page someone, so do not retry blindly.',
    idempotent: false,
  },
  props: {
    summary: Property.ShortText({
      displayName: 'Summary',
      description: 'One line that says what is wrong, for example Checkout returns errors. Better Stack shows it as the cause.',
      required: true,
    }),
    requesterEmail: Property.ShortText({
      displayName: 'Requester E-mail',
      description: 'The e-mail address of the person reporting the incident.',
      required: true,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'A short name for the incident, for example the affected service.',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'More detail. Better Stack posts it as the first comment of the incident.',
      required: false,
    }),
    ...betterStackProps.alertSwitches({ forUpdate: false }),
    escalationPolicyId: betterStackProps.escalationPolicy({
      description: 'Who is alerted and in what order. Leave empty to alert the person on call.',
    }),
  },
  async run({ auth, propsValue }) {
    return betterStackApi.one({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: betterStackApi.PATHS.incidents,
      body: betterStackApi.defined({
        summary: propsValue.summary,
        requester_email: propsValue.requesterEmail,
        name: betterStackApi.text(propsValue.name),
        description: betterStackApi.text(propsValue.description),
        ...betterStackProps.alertBody(propsValue),
        escalation_policy_id: betterStackApi.text(propsValue.escalationPolicyId),
      }),
    });
  },
});
