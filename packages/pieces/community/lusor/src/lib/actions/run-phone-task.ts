import { createAction, Property } from '@activepieces/pieces-framework';
import { lusorAuth } from '../common/auth';
import {
  LusorClient,
  validateMaxCredits,
  validateRequestKey,
} from '../common/client';
import {
  baseUrlProp,
  deviceProp,
  timeoutSecondsProp,
  waitProp,
  workspaceIdProp,
} from '../common/props';

export const runPhoneTaskAction = createAction({
  auth: lusorAuth,
  name: 'run_phone_task',
  displayName: 'Run Phone Task',
  description:
    'Run an autonomous AI agent task on a real iPhone or Android phone with optional device selection, request key, credit cap, and JSON Schema output.',
  props: {
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'Natural-language task instructions for the mobile agent.',
      required: true,
    }),
    device: deviceProp(
      'Target phone. Leave empty when your workspace has one phone.',
    ),
    requestKey: Property.ShortText({
      displayName: 'Request Key',
      description:
        'Optional idempotency key sent as the Idempotency-Key header (1 to 255 visible ASCII characters, no spaces). Reusing the same key returns the earlier task instead of starting a duplicate.',
      required: false,
    }),
    maxCredits: Property.Number({
      displayName: 'Max Credits',
      description:
        'Optional whole-number credit cap (at least 1) for this phone task.',
      required: false,
    }),
    schema: Property.Json({
      displayName: 'Output JSON Schema',
      description:
        'Optional JSON Schema object describing the structured answer.',
      required: false,
    }),
    read: Property.StaticDropdown({
      displayName: 'Read Mode',
      description: 'How Lusor reads the screen. Defaults to hybrid.',
      required: false,
      options: {
        options: [
          { label: 'Hybrid (default)', value: 'hybrid' },
          { label: 'Tree', value: 'tree' },
          { label: 'Screen (beta)', value: 'screen' },
        ],
      },
    }),
    workspaceId: workspaceIdProp(),
    wait: waitProp(
      'Poll until the phone task reaches a terminal status. Disable to return the task ID immediately and fetch results later with Get Phone Task Result.',
    ),
    timeoutSeconds: timeoutSecondsProp(),
    baseUrl: baseUrlProp(),
  },
  async run(context) {
    const props = context.propsValue;
    const trimmedPrompt = props.prompt.trim();
    if (trimmedPrompt.length === 0) {
      throw new Error('prompt is required to run a phone task.');
    }

    const idempotencyKey = validateRequestKey(props.requestKey);
    const maxCredits = validateMaxCredits(props.maxCredits);

    const payload: Record<string, unknown> = { prompt: trimmedPrompt };
    if (props.schema !== undefined) payload['schema'] = props.schema;
    if (maxCredits !== undefined) payload['maxCredits'] = maxCredits;
    if (props.read) payload['read'] = props.read;
    if (props.device) payload['device'] = props.device;
    if (props.workspaceId) payload['workspaceId'] = props.workspaceId;

    const client = new LusorClient({
      apiKey: context.auth.secret_text,
      baseUrl: props.baseUrl,
    });
    return client.agent(payload, {
      wait: props.wait ?? true,
      timeoutSeconds: props.timeoutSeconds,
      workspaceId: props.workspaceId,
      idempotencyKey,
    });
  },
});
