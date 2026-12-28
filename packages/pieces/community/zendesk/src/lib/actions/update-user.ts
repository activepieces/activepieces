import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';
import { userFieldsDynamicProp } from '../common/props';
import { updateUserOutputSchema } from '../output-schemas';

export const updateUserAction = createAction({
  auth: zendeskAuth,
  name: 'update-user',
  outputSchema: updateUserOutputSchema,
  classification: 'WRITE',
  displayName: 'Update User',
  description: 'Update existing user fields.',
  audience: 'human',
  aiMetadata: { description: 'Updates an existing user identified by user ID, changing name, email, phone, tags, or custom user fields. Use to edit a user record already in Zendesk. Note that the tags array REPLACES all existing tags rather than appending. At least one field must be provided, and emails must remain unique. Idempotent: re-applying the same field values leaves the user in the same state.', idempotent: true },
  props: {
    changes_info: Property.MarkDown({
      value: 'Fields left empty keep their current value. Custom checkbox fields are always saved.',
      variant: MarkdownVariant.INFO,
    }),
    user_id: Property.ShortText({
      displayName: 'User ID',
      description: "Find it in the user's profile URL in Zendesk.",
      placeholder: '12345',
      required: true,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'Jane Doe',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'jane@example.com',
      required: false,
    }),
    phone: Property.ShortText({
      displayName: 'Phone',
      placeholder: '+15551234567',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Replaces every tag on the user.',
      required: false,
    }),
    user_fields: userFieldsDynamicProp,
  },
  propertyGroups: [
    {
      key: 'user',
      display: 'section',
      label: 'User',
      icon: 'user',
      props: ['changes_info', 'user_id', 'name', 'email', 'phone'],
    },
    {
      key: 'tags',
      display: 'section',
      label: 'Tags',
      icon: 'tag',
      props: ['tags'],
    },
  ],
  async run({ propsValue, auth }) {
    const authentication = auth;
    const {
      user_id,
      name,
      email,
      phone,
      tags,
      user_fields,
    } = propsValue;

    const user: Record<string, unknown> = {};

    if (name !== undefined && name !== null && name !== '') {
      user.name = name.trim();
    }

    const optionalParams = {
      email,
      phone,
      tags,
    };

    for (const [key, value] of Object.entries(optionalParams)) {
      if (value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)) {
        user[key] = value;
      }
    }

    if (user_fields && typeof user_fields === 'object') {
      const userFieldsObj: Record<string, any> = {};

      for (const [propKey, value] of Object.entries(user_fields)) {
        if (value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)) {
          const fieldKey = propKey.startsWith('field_') ? propKey.substring(6) : propKey;
          userFieldsObj[fieldKey] = value;
        }
      }

      if (Object.keys(userFieldsObj).length > 0) {
        user.user_fields = userFieldsObj;
      }
    }

    if (Object.keys(user).length === 0) {
      throw new Error('No fields provided to update. Please specify at least one field to modify.');
    }

    try {
      const response = await httpClient.sendRequest({
        url: `${getZendeskBaseUrl(authentication)}/users/${user_id}.json`,
        method: HttpMethod.PUT,
        headers: {
          'Content-Type': 'application/json',
        },
        authentication: getZendeskAuthentication(authentication),
        body: {
          user,
        },
      });

      return {
        success: true,
        message: 'User updated successfully',
        data: response.body,
      };
    } catch (error) {
      const errorMessage = (error as Error).message;
      if (errorMessage.includes('400')) {
        throw new Error(
          'Invalid request parameters. Please check your input values and try again.'
        );
      }

      if (errorMessage.includes('401') || errorMessage.includes('403')) {
        throw new Error(
          'Authentication failed or insufficient permissions. Please check your API credentials and permissions to manage users.'
        );
      }

      if (errorMessage.includes('404')) {
        throw new Error(
          `User with ID ${user_id} not found. Please verify the user ID.`
        );
      }

      if (errorMessage.includes('422')) {
        throw new Error(
          'Validation error. The user email may already exist or be invalid. User emails must be unique and cannot be empty.'
        );
      }

      if (errorMessage.includes('429')) {
        throw new Error(
          'Rate limit exceeded. Please wait a moment before trying again.'
        );
      }

      throw new Error(`Failed to update user: ${errorMessage}`);
    }
  },
});
