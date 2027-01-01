import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const deleteDraft = createAction({
  auth: socialMediaStudioAuth,
  name: 'delete_draft',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Draft',
  description: 'Deletes a draft.',
  audience: 'both',
  aiMetadata: {
    description:
      'Delete a draft. Snapchat is not supported in this posting connector release.',
    idempotent: false,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'Draft UUID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'delete_draft',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
