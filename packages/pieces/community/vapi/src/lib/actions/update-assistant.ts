import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { Vapi } from '@vapi-ai/server-sdk';
import { vapiAuth } from '../auth';
import { createVapiClient } from '../common/client';
import { toJsonObject } from '../common/json-object';

export const updateAssistant = createAction({
  auth: vapiAuth,
  name: 'update_assistant',
  classification: 'WRITE',
  displayName: 'Update Assistant',
  description:
    "Change an assistant's name, messages, model or system prompt.",
  audience: 'both',
  aiMetadata: { description: 'Modify the configuration of an existing Vapi assistant identified by its ID, setting fields such as name, first message, end-call message, model/provider, and a system prompt. Use to reconfigure a voice agent before placing calls. Key constraint: the system-prompt/instructions field requires both model and provider to be supplied (and model and provider must always be given together), otherwise the call errors. Idempotent: applying the same values leaves the assistant in the same state.', idempotent: true },
  propertyGroups: [
    {
      key: 'assistant',
      display: 'section',
      label: 'Assistant to Update',
      icon: 'user',
      props: ['assistantId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['changesInfo', 'name', 'firstMessage', 'endCallMessage'],
    },
    {
      key: 'model',
      display: 'section',
      label: 'Model Settings',
      icon: 'sliders',
      props: ['modelInfo', 'provider', 'model', 'instructions'],
    },
  ],
  props: {
    assistantId: Property.ShortText({
      displayName: 'Assistant ID',
      description: 'Find it on the Assistants page of your Vapi dashboard.',
      placeholder: '5b0a4a08-133c-4146-9315-0984f8c6be80',
      required: true,
    }),
    changesInfo: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'Support Agent',
      required: false,
    }),
    firstMessage: Property.LongText({
      displayName: 'First Message',
      description: 'What the assistant says when a call starts.',
      placeholder: 'Hi, this is Ava from Acme. How can I help?',
      required: false,
    }),
    endCallMessage: Property.LongText({
      displayName: 'End Call Message',
      description: 'What the assistant says before it hangs up.',
      placeholder: 'Thanks for calling. Goodbye!',
      required: false,
    }),
    modelInfo: Property.MarkDown({
      value: 'Fill Provider and Model together. System Prompt needs both.',
      variant: MarkdownVariant.INFO,
    }),
    provider: Property.ShortText({
      displayName: 'Provider',
      placeholder: 'openai',
      required: false,
      width: 'half',
    }),
    model: Property.ShortText({
      displayName: 'Model',
      placeholder: 'gpt-4o',
      required: false,
      width: 'half',
    }),
    instructions: Property.LongText({
      displayName: 'System Prompt',
      description: 'The instructions the assistant follows on every call.',
      placeholder: 'You are a friendly receptionist for Acme Dental.',
      required: false,
    }),
    overrides: Property.Json({
      displayName: 'Additional Overrides',
      description: 'Other assistant fields to change, as JSON. Fields above win.',
      required: false,
      advanced: true,
    }),
  },
  async run(context) {
    const client = createVapiClient(context.auth.secret_text);
    const {
      assistantId,
      name,
      firstMessage,
      instructions,
      model,
      provider,
      endCallMessage,
      overrides,
    } = context.propsValue;

    const request: Vapi.UpdateAssistantDto = { id: assistantId };

    if (name) request.name = name;
    if (firstMessage) request.firstMessage = firstMessage;
    if (endCallMessage) request.endCallMessage = endCallMessage;

    const hasModel = Boolean(model);
    const hasProvider = Boolean(provider);
    const hasInstructions = Boolean(instructions);

    if (hasModel !== hasProvider) {
      throw new Error(
        'Model and Provider must be supplied together when updating the assistant model configuration.'
      );
    }

    if (hasInstructions && !(hasModel && hasProvider)) {
      throw new Error(
        'System Prompt requires both Model and Provider.'
      );
    }

    if (hasModel && hasProvider) {
      request.model = {
        provider,
        model,
        ...(instructions
          ? { messages: [{ role: 'system', content: instructions }] }
          : {}),
      } as Vapi.UpdateAssistantDtoModel;
    }

    const extra = toJsonObject(overrides);
    if (extra) {
      const requestRecord = request as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(extra)) {
        if (!(key in request) && key !== 'id') {
          requestRecord[key] = value;
        }
      }
    }

    const assistant = await client.assistants.update(request);
    return assistant;
  },
});
