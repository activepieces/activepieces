import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { vapiAuth } from '../auth';
import { vapiApi, vapiUtils } from '../common/vapi-api';
import { vapiOutputSchemas } from '../common/output-schemas';

const { isRecord } = vapiUtils;

function mergeAssistantModel({
  existingModel,
  overrideModel,
  provider,
  model,
  systemPrompt,
}: {
  existingModel: unknown;
  overrideModel?: unknown;
  provider?: string;
  model?: string;
  systemPrompt?: string;
}): Record<string, unknown> | undefined {
  if (overrideModel === undefined && provider === undefined && model === undefined && systemPrompt === undefined) {
    return undefined;
  }
  if (overrideModel !== undefined && !isRecord(overrideModel)) {
    throw new Error('The "model" key in Additional Overrides must be a JSON object.');
  }
  const merged: Record<string, unknown> = {
    ...(isRecord(existingModel) ? existingModel : {}),
    ...(overrideModel ?? {}),
  };
  if (provider !== undefined) {
    merged['provider'] = provider;
  }
  if (model !== undefined) {
    merged['model'] = model;
  }
  if (systemPrompt !== undefined) {
    const currentMessages = Array.isArray(merged['messages']) ? merged['messages'] : [];
    const otherMessages = currentMessages.filter((message) => !(isRecord(message) && message['role'] === 'system'));
    merged['messages'] = [{ role: 'system', content: systemPrompt }, ...otherMessages];
  }
  if (typeof merged['provider'] !== 'string' || typeof merged['model'] !== 'string') {
    throw new Error(
      'This assistant has no model yet, so its system prompt cannot be set. Set a model first: Update Assistant takes Model and Provider.'
    );
  }
  return merged;
}

async function updateAssistantWithMerge({
  apiKey,
  assistantId,
  fields,
  overrides,
  provider,
  model,
  systemPrompt,
}: {
  apiKey: string;
  assistantId: string;
  fields: Record<string, unknown>;
  overrides?: Record<string, unknown>;
  provider?: string;
  model?: string;
  systemPrompt?: string;
}): Promise<Record<string, unknown>> {
  const id = vapiUtils.requireId({ value: assistantId, fieldName: 'Assistant ID' });
  const overrideModel = overrides?.['model'];
  const restOverrides = Object.fromEntries(
    Object.entries(overrides ?? {}).filter(([key]) => key !== 'model' && key !== 'id')
  );
  const body: Record<string, unknown> = { ...restOverrides, ...fields };
  const touchesModel =
    overrideModel !== undefined || provider !== undefined || model !== undefined || systemPrompt !== undefined;
  if (touchesModel) {
    const existing = await vapiApi.request<unknown>({
      apiKey,
      method: HttpMethod.GET,
      path: `/assistant/${id}`,
      operation: 'get assistant',
    });
    const mergedModel = mergeAssistantModel({
      existingModel: isRecord(existing) ? existing['model'] : undefined,
      overrideModel,
      provider,
      model,
      systemPrompt,
    });
    if (mergedModel) {
      body['model'] = mergedModel;
    }
  }
  if (Object.keys(body).length === 0) {
    throw new Error('Provide at least one field to update.');
  }
  const updated = await vapiApi.request<unknown>({
    apiKey,
    method: HttpMethod.PATCH,
    path: `/assistant/${id}`,
    operation: 'update assistant',
    body,
  });
  return vapiUtils.stripSecrets(updated);
}

function messageText(value: string | undefined | null): string | undefined {
  const text = optionalText(value);
  return text === undefined ? undefined : vapiUtils.withVapiVariables(text);
}

function optionalText(value: string | undefined | null): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return value.trim() === '' ? undefined : value;
}

export const updateAssistant = createAction({
  auth: vapiAuth,
  name: 'update_assistant',
  classification: 'WRITE',
  displayName: 'Update Assistant',
  description: "Change an assistant's name, messages, model or system prompt.",
  audience: 'human',
  outputSchema: vapiOutputSchemas.assistant,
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
      description: 'Said when a call starts. Write Vapi variables as [[customerName]].',
      placeholder: 'Hi, this is Ava from Acme. How can I help?',
      required: false,
    }),
    endCallMessage: Property.LongText({
      displayName: 'End Call Message',
      description: 'Said before hanging up. Write Vapi variables as [[customerName]].',
      placeholder: 'Thanks for calling. Goodbye!',
      required: false,
    }),
    modelInfo: Property.MarkDown({
      value:
        'Fill Provider and Model together, or leave both empty. Other model settings, such as tools and temperature, are kept.',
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
      description: 'Replaces the current prompt. Write Vapi variables as [[customerName]].',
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
    const { assistantId, name, firstMessage, instructions, model, provider, endCallMessage, overrides } =
      context.propsValue;
    const modelValue = optionalText(model);
    const providerValue = optionalText(provider);
    if ((modelValue === undefined) !== (providerValue === undefined)) {
      throw new Error('Model and Provider must be supplied together when updating the assistant model configuration.');
    }
    const fields: Record<string, unknown> = {};
    const nameValue = optionalText(name);
    const firstMessageValue = messageText(firstMessage);
    const endCallMessageValue = messageText(endCallMessage);
    if (nameValue !== undefined) fields['name'] = nameValue;
    if (firstMessageValue !== undefined) fields['firstMessage'] = firstMessageValue;
    if (endCallMessageValue !== undefined) fields['endCallMessage'] = endCallMessageValue;
    return updateAssistantWithMerge({
      apiKey: context.auth.secret_text,
      assistantId,
      fields,
      overrides: vapiUtils.parseJsonObject({ value: overrides, fieldName: 'Additional Overrides' }),
      provider: providerValue,
      model: modelValue,
      systemPrompt: messageText(instructions),
    });
  },
});

export const assistantUpdater = {
  mergeModel: mergeAssistantModel,
  update: updateAssistantWithMerge,
  optionalText,
  messageText,
};
