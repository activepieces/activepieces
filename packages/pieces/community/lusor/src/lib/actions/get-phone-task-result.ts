import { createAction, Property } from '@activepieces/pieces-framework';
import { lusorAuth } from '../common/auth';
import { LusorClient } from '../common/client';
import { baseUrlProp, workspaceIdProp } from '../common/props';

export const getPhoneTaskResultAction = createAction({
  auth: lusorAuth,
  name: 'get_phone_task_result',
  displayName: 'Get Phone Task Result',
  description:
    'Get the status and result of a phone task started by Run Phone Task.',
  props: {
    taskId: Property.ShortText({
      displayName: 'Task ID',
      description: 'The task ID returned by Run Phone Task.',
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
    return client.agentStatus(props.taskId, props.workspaceId);
  },
});
