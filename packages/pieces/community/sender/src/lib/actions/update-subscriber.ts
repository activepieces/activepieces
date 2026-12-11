import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { senderAuth } from '../auth';
import { senderApi } from '../common/api';
import { senderProps } from '../common/props';
import { senderSubscriberWriteOutputSchema } from '../output-schemas';

export const updateSubscriberAction = createAction({
  auth: senderAuth,
  name: 'update_subscriber',
  outputSchema: senderSubscriberWriteOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Subscriber',
  description: 'Update an existing subscriber\'s data',
  audience: 'human',
  aiMetadata: { description: "Updates an existing subscriber's name, phone, or custom fields in a Sender account, identified by subscriber ID. Use when the contact already exists and you only need to change attributes; to create-or-update by email use Add / Update Subscriber instead. Idempotent: applying the same values repeatedly yields the same result.", idempotent: true },
  props: {
    subscriber: senderProps.subscriber({ required: true }),
    info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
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
    customFields: Property.Json({
      displayName: 'Custom Fields',
      description: 'Values keyed by field, e.g. {"{$company}": "Acme"}.',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Not used. The subscriber picked above is updated.',
      advanced: true,
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'subscriber', display: 'section', label: 'Subscriber to Update', icon: 'user', props: ['subscriber'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['info', 'firstname', 'lastname', 'phone', 'customFields'] },
  ],
  async run(context) {
    const { subscriber, firstname, lastname } = context.propsValue;
    const current = await senderApi.getSubscriber({ auth: context.auth, subscriberId: subscriber });
    return await senderApi.updateSubscriber({
      auth: context.auth,
      subscriberId: subscriber,
      firstname: firstname || (current.firstname ?? undefined),
      lastname: lastname || (current.lastname ?? undefined),
      phone: context.propsValue.phone,
      customFields: context.propsValue.customFields,
    });
  },
});
