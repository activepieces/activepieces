import { createAction, Property } from '@activepieces/pieces-framework';
import { lusorAuth } from '../common/auth';
import { LusorClient } from '../common/client';
import { baseUrlProp, workspaceIdProp } from '../common/props';

export const stopSessionAction = createAction({
  auth: lusorAuth,
  name: 'stop_session',
  displayName: 'Stop Session',
  description: 'Stop a running phone task or session by its task ID.',
  props: {
    taskId: Property.ShortText({
      displayName: 'Task ID',
      description: 'The task or session ID to stop.',
      required: true,
    }),
    workspaceId: workspaceIdProp(),
    baseUrl: baseUrlProp(),
  },
  async run(context) {
    const props = context.propsValue;
    const client = new LusorClient({
      apiKey: context.auth.secret_text,
      baseUrl: props.baseUrl,
    });
    return client.stopSession(props.taskId, props.workspaceId);
  },
});
