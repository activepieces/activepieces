import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { senderAuth } from '../auth';
import { senderApi } from '../common/api';
import { senderProps } from '../common/props';
import { senderSubscriberWriteOutputSchema } from '../output-schemas';

export const addUpdateSubscriberAction = createAction({
  auth: senderAuth,
  name: 'add_update_subscriber',
  outputSchema: senderSubscriberWriteOutputSchema,
  classification: 'WRITE',
  displayName: 'Add / Update Subscriber',
  description: 'Adds a subscriber, or updates them if the email already exists',
  audience: 'human',
  aiMetadata: { description: 'Upserts a subscriber in a Sender account by email: creates the contact if the email is new, otherwise updates its name, phone, group membership, and custom fields. Use to ensure a contact exists with given details before campaigns or grouping. Keyed on email, so repeating the same call is idempotent (no duplicate contact); note the optional flag that triggers automation workflows on the subscriber.', idempotent: true },
  props: {
    info: Property.MarkDown({
      value: 'If the email already belongs to a subscriber, that subscriber is updated.',
      variant: MarkdownVariant.INFO,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'jane@example.com',
      required: true,
    }),
    firstname: Property.ShortText({
      displayName: 'First Name',
      placeholder: 'Jane',
      width: 'half',
      required: false,
    }),
    lastname: Property.ShortText({
      displayName: 'Last Name',
      placeholder: 'Doe',
      width: 'half',
      required: false,
    }),
    phone: Property.ShortText({
      displayName: 'Phone',
      description: 'Include the country code.',
      placeholder: '+37061234567',
      required: false,
    }),
    groups: senderProps.groupIds({ required: false, description: 'Groups to add the subscriber to.' }),
    customFields: Property.Json({
      displayName: 'Custom Fields',
      description: 'Values keyed by field, e.g. {"{$company}": "Acme"}.',
      required: false,
    }),
    triggerAutomation: Property.Checkbox({
      displayName: 'Trigger Automation',
      description: 'Start the Sender automations this subscriber qualifies for.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['info', 'email', 'firstname', 'lastname', 'phone'] },
    { key: 'lists', display: 'section', label: 'Groups and Fields', icon: 'users', props: ['groups', 'customFields'] },
  ],
  async run(context) {
    return await senderApi.upsertSubscriber({
      auth: context.auth,
      email: context.propsValue.email,
      firstname: context.propsValue.firstname,
      lastname: context.propsValue.lastname,
      phone: context.propsValue.phone,
      groups: context.propsValue.groups,
      customFields: context.propsValue.customFields,
      triggerAutomation: context.propsValue.triggerAutomation ? true : undefined,
    });
  },
});
