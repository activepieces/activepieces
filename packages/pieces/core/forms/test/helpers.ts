import { createMockPollingTriggerContext } from '../../../framework/src/lib/test';
import { onChatSubmission } from '../src/lib/triggers/chat-trigger';
import { onFormSubmission } from '../src/lib/triggers/form-trigger';

export const runChat = (body: Record<string, unknown>) =>
  onChatSubmission.run(webhookContext({ propsValue: {}, body }));

export const runForm = ({ inputs, body }: { inputs: FormInput[]; body: Record<string, unknown> }) =>
  onFormSubmission.run(webhookContext({ propsValue: { inputs }, body }));

export const firstRecord = (output: unknown): Record<string, unknown> => {
  if (!Array.isArray(output) || !isRecord(output[0])) {
    throw new Error('trigger returned no record');
  }
  return output[0];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const webhookContext = ({ propsValue, body }: { propsValue: Record<string, unknown>; body: Record<string, unknown> }) => ({
  ...createMockPollingTriggerContext({ propsValue }),
  payload: { body, headers: {}, queryParams: {} },
});

type FormInput = { displayName: string; type: string; required: boolean };
