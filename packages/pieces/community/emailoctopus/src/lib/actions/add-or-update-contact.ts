import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { emailOctopusAuth } from '../auth';
import { emailOctopusApi } from '../common/api';
import { emailOctopusProps } from '../common/props';
import { contactOutputSchema } from '../output-schemas';

export const addOrUpdateContactAction = createAction({
  auth: emailOctopusAuth,
  name: 'add_or_update_contact',
  outputSchema: contactOutputSchema,
  classification: 'WRITE',
  displayName: 'Add / Update Contact',
  description:
    'Adds a new contact to a list or updates an existing contact if one exists.',
  audience: 'human',
  aiMetadata: {
    description:
      'Upserts a contact into an EmailOctopus list by email address: creates it if absent, otherwise updates its fields, status, and tags. Use to ensure a subscriber exists or to set/refresh their details in one call. Requires the target list id and email; supplied tags are merged in (existing tags are not removed). Idempotent — repeating with the same input converges to the same contact state.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'contact',
      display: 'section',
      label: 'Contact',
      icon: 'user',
      props: ['list_id', 'email_address'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Details',
      icon: 'sliders',
      props: ['details_info', 'fields', 'tags', 'status'],
    },
  ],
  props: {
    list_id: emailOctopusProps.listId({
      required: true,
      description: 'The list to add the contact to, or update it in.',
    }),
    email_address: Property.ShortText({
      displayName: 'Email Address',
      description: 'Added if new, updated if already in the list.',
      placeholder: 'jane@example.com',
      required: true,
    }),
    details_info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    fields: emailOctopusProps.fields({
      required: true,
      description: 'Custom fields set up on the chosen list.',
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Tags to add. Tags already on the contact are kept.',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        options: [
          { label: 'Subscribed', value: 'subscribed' },
          { label: 'Unsubscribed', value: 'unsubscribed' },
          { label: 'Pending', value: 'pending' },
        ],
      },
    }),
  },
  async run(context) {
    const { list_id, email_address, fields, tags, status } =
      context.propsValue;
    return await emailOctopusApi.upsertContact({
      auth: context.auth,
      listId: list_id,
      emailAddress: email_address,
      fields,
      tags: tags?.map(String),
      status,
    });
  },
});
