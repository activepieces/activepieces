import { createAction, Property } from '@activepieces/pieces-framework';
import { Vapi } from '@vapi-ai/server-sdk';
import { vapiAuth } from '../auth';
import { createVapiClient } from '../common/client';
import { toJsonObject } from '../common/json-object';

export const createCall = createAction({
  auth: vapiAuth,
  name: 'create_call',
  classification: 'WRITE',
  displayName: 'Create Call',
  description: 'Create an outbound phone call using a Vapi assistant.',
  audience: 'both',
  aiMetadata: { description: 'Place an outbound phone call through Vapi, having the specified AI voice assistant call a customer number. Use to initiate a live voice conversation; requires the assistant ID, a Vapi-registered phone number ID, and the destination number in E.164 format, with optional per-call assistant overrides. Not idempotent: each call places a new phone call.', idempotent: false },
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
    const client = createVapiClient(context.auth.secret_text);
    const { assistantId, phoneNumberId, customerNumber, name, assistantOverrides: rawAssistantOverrides } =
      context.propsValue;

    const request: Vapi.CreateCallDto = {
      assistantId,
      phoneNumberId,
      customer: { number: customerNumber },
    };

    if (name) request.name = name;
    const assistantOverrides = toJsonObject(rawAssistantOverrides);
    if (assistantOverrides) {
      request.assistantOverrides = assistantOverrides as Vapi.AssistantOverrides;
    }

    const call = await client.calls.create(request);
    return call;
  },
});
