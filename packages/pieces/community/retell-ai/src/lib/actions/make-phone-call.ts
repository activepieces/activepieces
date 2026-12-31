import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { retellAiAuth } from '../common/auth';
import { apiKeyOf, retellApiCall } from '../common/client';
import { retellInput } from '../common/input';
import { agentIdDropdown } from '../common/props';
import { retellSchemas } from '../common/schemas';

export const makePhoneCall = createAction({
  auth: retellAiAuth,
  name: 'make_phone_call',
  classification: 'WRITE',
  displayName: 'Make Phone Call',
  description: 'Places an outbound call handled by a Retell voice agent.',
  audience: 'human',
  aiMetadata: {
    description:
      'Places an outbound phone call from a Retell number, handled by a Retell voice agent. Billed per minute; each run dials again.',
    idempotent: false,
  },
  props: {
    fromNumber: Property.ShortText({
      displayName: 'From Number',
      description: 'A number bought from or imported to Retell, in E.164 format.',
      required: true,
      placeholder: '+14155550123',
      width: 'half',
    }),
    toNumber: Property.ShortText({
      displayName: 'To Number',
      description: 'In E.164 format. Numbers bought from Retell can only call the countries Retell supports.',
      required: true,
      placeholder: '+14155550199',
      width: 'half',
    }),
    overrideAgentId: agentIdDropdown({
      displayName: 'Agent',
      description: 'Empty = the outbound agent bound to From Number.',
    }),
    overrideAgentVersion: Property.Number({
      displayName: 'Agent Version',
      description: 'For this call only. Empty = the latest version of the Agent above, or the version bound to From Number if no Agent is set.',
      required: false,
    }),
    dynamicVariables: Property.Object({
      displayName: 'Dynamic Variables',
      description: 'Values for the variables in the agent prompt, sent as text.',
      required: false,
    }),
    metadata: Property.Object({
      displayName: 'Metadata',
      description: 'Your own key-value data, stored with the call.',
      required: false,
      advanced: true,
    }),
    customSipHeaders: Property.Object({
      displayName: 'Custom SIP Headers',
      description: 'Extra SIP headers to send with the call.',
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    {
      key: 'call',
      display: 'section',
      label: 'Call',
      icon: 'send',
      props: ['fromNumber', 'toNumber'],
    },
    {
      key: 'agent',
      display: 'section',
      label: 'Agent',
      icon: 'users',
      props: ['overrideAgentId', 'overrideAgentVersion', 'dynamicVariables'],
    },
  ],
  outputSchema: retellSchemas.rawCall,
  async run({ propsValue, auth }) {
    const body: Record<string, unknown> = {
      from_number: retellInput.e164({ value: propsValue.fromNumber, label: 'From Number' }),
      to_number: retellInput.e164({ value: propsValue.toNumber, label: 'To Number' }),
    };
    const agentId = retellInput.optionalText(propsValue.overrideAgentId);
    if (agentId !== undefined) {
      body['override_agent_id'] = agentId;
    }
    const version = retellInput.optionalInteger({
      value: propsValue.overrideAgentVersion,
      label: 'Agent Version',
      min: 0,
    });
    if (version !== undefined) {
      body['override_agent_version'] = version;
    }
    const metadata = retellInput.objectValue({ value: propsValue.metadata, label: 'Metadata' });
    if (metadata !== undefined) {
      body['metadata'] = metadata;
    }
    const variables = retellInput.stringMap({ value: propsValue.dynamicVariables, label: 'Dynamic Variables' });
    if (variables !== undefined) {
      body['retell_llm_dynamic_variables'] = variables;
    }
    const sipHeaders = retellInput.stringMap({ value: propsValue.customSipHeaders, label: 'Custom SIP Headers' });
    if (sipHeaders !== undefined) {
      body['custom_sip_headers'] = sipHeaders;
    }
    return retellApiCall({
      apiKey: apiKeyOf(auth),
      method: HttpMethod.POST,
      path: '/v2/create-phone-call',
      body,
    });
  },
});
