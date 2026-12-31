import { createAction } from '@activepieces/pieces-framework';
import { lusorAuth } from '../common/auth';
import { LusorClient } from '../common/client';
import { baseUrlProp, workspaceIdProp } from '../common/props';

export const listPhonesAction = createAction({
  auth: lusorAuth,
  name: 'list_phones',
  displayName: 'List Phones',
  description:
    'List all phones in the workspace, including paired own phones and Lusor Cloud Phones.',
  props: {
    workspaceId: workspaceIdProp(),
    baseUrl: baseUrlProp(),
  },
  async run(context) {
    const client = new LusorClient({
      apiKey: context.auth.secret_text,
      baseUrl: context.propsValue.baseUrl,
    });
    return client.listPhones(context.propsValue.workspaceId);
  },
});
