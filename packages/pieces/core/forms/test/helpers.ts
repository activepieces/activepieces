import { onChatSubmission } from '../src/lib/triggers/chat-trigger';
import { onFormSubmission } from '../src/lib/triggers/form-trigger';

type FormInput = { displayName: string; type: string; required: boolean };

export const runChat = (body: Record<string, unknown>) =>
  onChatSubmission.run(Object.assign({ payload: { body } }) as never);

export const runForm = ({ inputs, body }: { inputs: FormInput[]; body: Record<string, unknown> }) =>
  onFormSubmission.run(Object.assign({ payload: { body }, propsValue: { inputs } }) as never);
