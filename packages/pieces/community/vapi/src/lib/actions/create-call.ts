import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { vapiAuth } from '../auth';
import { vapiApi, vapiUtils } from '../common/vapi-api';
import { vapiOutputSchemas } from '../common/output-schemas';

async function startCall({
  apiKey,
  assistantId,
  phoneNumberId,
  customer,
  name,
  assistantOverrides,
}: {
  apiKey: string;
  assistantId: string;
  phoneNumberId: string;
  customer: Record<string, string>;
  name?: string;
  assistantOverrides?: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const body: Record<string, unknown> = {
    assistantId: assistantId.trim(),
    phoneNumberId: phoneNumberId.trim(),
    customer,
  };
  if (name !== undefined && name !== '') {
    body['name'] = name;
  }
  if (assistantOverrides !== undefined && Object.keys(assistantOverrides).length > 0) {
    body['assistantOverrides'] = assistantOverrides;
  }
  const call = await vapiApi.request<unknown>({
    apiKey,
    method: HttpMethod.POST,
    path: '/call',
    operation: 'create call',
    body,
  });
  return vapiUtils.cleanCall(call);
}

export const createCall = createAction({
  auth: vapiAuth,
  name: 'create_call',
  classification: 'WRITE',
  displayName: 'Create Call',
  description: 'Create an outbound phone call using a Vapi assistant.',
  audience: 'human',
  outputSchema: vapiOutputSchemas.call,
  propertyGroups: [
    {
      key: 'from',
      display: 'section',
      label: 'Call From',
      icon: 'send',
      props: ['assistantId', 'phoneNumberId'],
    },
    {
      key: 'to',
      display: 'section',
      label: 'Call To',
      icon: 'user',
      props: ['customerNumber'],
    },
  ],
  props: {
    assistantId: Property.ShortText({
      displayName: 'Assistant ID',
      description: 'Find it on the Assistants page of your Vapi dashboard.',
      placeholder: '5b0a4a08-133c-4146-9315-0984f8c6be80',
      required: true,
    }),
    phoneNumberId: Property.ShortText({
      displayName: 'Phone Number ID',
      description: 'The Vapi number the call comes from, on the Phone Numbers page.',
      placeholder: '9e4b2c1a-7f3d-4e8b-a2c6-1d5f0b3e7a94',
      required: true,
    }),
    customerNumber: Property.ShortText({
      displayName: 'Customer Phone Number',
      description: 'The number to call, in E.164 format.',
      placeholder: '+14155551234',
      required: true,
    }),
    name: Property.ShortText({
      displayName: 'Call Name',
      description: 'A label to find this call later in your Vapi dashboard.',
      placeholder: 'Follow-up with Jane Doe',
      required: false,
      advanced: true,
    }),
    assistantOverrides: Property.Json({
      displayName: 'Assistant Overrides',
      description: 'Assistant settings to change for this call only, as JSON.',
      required: false,
      advanced: true,
    }),
  },
  async run(context) {
    const { assistantId, phoneNumberId, customerNumber, name, assistantOverrides } = context.propsValue;
    return startCall({
      apiKey: context.auth.secret_text,
      assistantId,
      phoneNumberId,
      customer: { number: customerNumber.trim() },
      name: name ?? undefined,
      assistantOverrides: vapiUtils.parseJsonObject({ value: assistantOverrides, fieldName: 'Assistant Overrides' }),
    });
  },
});

export const callStarter = { start: startCall };
