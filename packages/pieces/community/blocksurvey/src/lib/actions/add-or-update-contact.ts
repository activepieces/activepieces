import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, InputPropertyMap, OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import { blockSurveyAuth } from '../common/auth';
import { blockSurveyRequest, workspaceDropdown, workspaceItemDropdown } from '../common/client';

type ListField = { key: string; label: string };

export const addOrUpdateContact = createAction({
  auth: blockSurveyAuth,
  name: 'add_or_update_contact',
  displayName: 'Add or Update Contact',
  description: 'Adds a contact to a contact list, or updates it if the email is already in the list.',
  props: {
    workspaceId: workspaceDropdown,
    listId: workspaceItemDropdown('Contact List', 'The contact list to add the contact to.', '/lists'),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'The contact is matched on this email address.',
      required: true,
    }),
    fields: Property.DynamicProperties({
      auth: blockSurveyAuth,
      displayName: 'Fields',
      required: false,
      refreshers: ['workspaceId', 'listId'],
      props: async ({ auth, workspaceId, listId }) => {
        if (!auth || !workspaceId || !listId) {
          return {};
        }
        const fields = await blockSurveyRequest<ListField[]>(auth as OAuth2PropertyValue, HttpMethod.GET, '/lists/fields', {
          queryParams: { teamId: workspaceId as string, listId: listId as string },
        });
        const props: InputPropertyMap = {};
        // Email has its own input above
        (fields || [])
          .filter((field) => field.key !== 'email')
          .forEach((field) => {
            props[field.key] = Property.ShortText({ displayName: field.label, required: false });
          });
        return props;
      },
    }),
  },
  async run(context) {
    const { workspaceId, listId, email, fields } = context.propsValue;
    const cleanFields: Record<string, unknown> = {};
    Object.entries(fields || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        cleanFields[key] = value;
      }
    });
    return blockSurveyRequest(context.auth, HttpMethod.POST, '/contacts', {
      body: { teamId: workspaceId, listId, email, fields: cleanFields },
    });
  },
});
