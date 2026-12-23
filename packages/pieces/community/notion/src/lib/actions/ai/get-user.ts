import { createAction, Property } from '@activepieces/pieces-framework';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import { notionGetUserActionOutputSchema } from '../../output-schemas';

export const getUserAction = createAction({
  auth: notionAuth,
  name: 'notion_get_user',
  classification: 'READ',
  displayName: 'Get User',
  description: "Fetches a single workspace user's details by id.",
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single workspace user\'s details by id (resolve via notion_list_users). Use to confirm a user\'s name/type/email before referencing them. Requires the "Read user information" capability. Read-only.',
    idempotent: true,
  },
  outputSchema: notionGetUserActionOutputSchema,
  props: {
    user_id: Property.ShortText({
      displayName: 'User ID',
      description:
        'The id of the workspace user to retrieve. Resolve via notion_list_users.',
      required: true,
    }),
  },
  async run(context) {
    const { user_id } = context.propsValue;

    if (!user_id) {
      throw new Error('User ID is required');
    }

    const client = notionClient.create({ auth: context.auth });

    try {
      const user = await client.users.retrieve({
        user_id: user_id,
      });
      return {
        id: user.id,
        name: user.name,
        type: user.type,
        avatar_url: user.avatar_url,
        email: user.type === 'person' ? user.person?.email : undefined,
        bot: user.type === 'bot' ? user.bot : undefined,
      };
    } catch (error) {
      const { message, code } = notionClient.parseError({ error });
      if (
        message?.includes('permissions') ||
        code === 'unauthorized' ||
        code === 'restricted_resource'
      ) {
        throw new Error(
          'Integration lacks the "Read user information" capability. Enable it for your Notion integration to retrieve users.'
        );
      }
      if (code === 'object_not_found') {
        throw new Error(
          'User not found. Resolve a valid user id via notion_list_users.'
        );
      }
      throw error;
    }
  },
});
