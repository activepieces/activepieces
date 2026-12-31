import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from '../common/client';
import { campaignMonitorAuth } from '../auth';
import { clientId } from '../common/props';
import { createListOutputSchema } from '../output-schemas';

export const createListAction = createAction({
  auth: campaignMonitorAuth,
  name: 'create_list',
  classification: 'WRITE',
  displayName: 'Create List',
  description: 'Creates a new subscriber list for a client.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a new subscriber list under a Campaign Monitor client and returns its list ID. Choose this to set up a fresh audience before adding subscribers. Not idempotent: every call creates another list, even with the same title.',
    idempotent: false,
  },
  outputSchema: createListOutputSchema,
  propertyGroups: [
    {
      key: 'list',
      display: 'section',
      label: 'List',
      icon: 'users',
      props: ['clientId', 'title'],
    },
    {
      key: 'signup',
      display: 'section',
      label: 'Signup and unsubscribe',
      icon: 'sliders',
      props: [
        'unsubscribeSetting',
        'confirmedOptIn',
        'confirmationSuccessPage',
        'unsubscribePage',
      ],
    },
  ],
  props: {
    clientId: clientId,
    title: Property.ShortText({
      displayName: 'Title',
      description: 'Must be unique for this client.',
      required: true,
    }),
    unsubscribeSetting: Property.StaticDropdown({
      displayName: 'Unsubscribe Setting',
      description: 'Which lists someone leaves when they unsubscribe here.',
      required: true,
      defaultValue: 'AllClientLists',
      display: 'cards',
      options: {
        options: [
          { label: 'All client lists', value: 'AllClientLists' },
          { label: 'Only this list', value: 'OnlyThisList' },
        ],
      },
    }),
    confirmedOptIn: Property.Checkbox({
      displayName: 'Confirmed Opt-In',
      description: 'New subscribers must confirm by email first.',
      required: false,
      defaultValue: false,
    }),
    confirmationSuccessPage: Property.ShortText({
      displayName: 'Confirmation Success Page URL',
      description:
        'Only used with Confirmed Opt-In. Empty: the default page.',
      required: false,
      placeholder: 'https://example.com/welcome',
    }),
    unsubscribePage: Property.ShortText({
      displayName: 'Unsubscribe Page URL',
      description: 'Page shown after unsubscribing. Empty: the default page.',
      required: false,
      placeholder: 'https://example.com/goodbye',
    }),
  },
  async run({ propsValue, auth }) {
    const response = await makeRequest({
      auth: { apiKey: auth.secret_text },
      method: HttpMethod.POST,
      path: `/lists/${propsValue.clientId}.json`,
      body: {
        Title: propsValue.title,
        UnsubscribePage: propsValue.unsubscribePage ?? '',
        UnsubscribeSetting: propsValue.unsubscribeSetting,
        ConfirmedOptIn: propsValue.confirmedOptIn ?? false,
        ConfirmationSuccessPage: propsValue.confirmationSuccessPage ?? '',
      },
    });
    return {
      listId: String(response.body),
      title: propsValue.title,
    };
  },
});
