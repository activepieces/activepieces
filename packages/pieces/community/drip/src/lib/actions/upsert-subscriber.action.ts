import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dripCommon } from '../common';
import { dripApi } from '../common/client';
import { dripAuth } from '../auth';
import { dripOutputSchemas } from '../output-schemas';

export const dripUpsertSubscriberAction = createAction({
  auth: dripAuth,
  name: 'upsert_subscriber',
  classification: 'WRITE',
  description: 'Creates a subscriber, or updates the one with this email.',
  audience: 'human',
  aiMetadata: { description: 'Creates a subscriber in a Drip account, or updates the existing one matched by email address, setting tags, custom fields, and contact details (name, address, phone, location). Use to add a new contact or keep an existing contact in sync. Idempotent: matched on the stable email, so repeating with the same input converges to the same record.', idempotent: true },
  displayName: 'Create or Update Subscriber',
  propertyGroups: [
    { key: 'subscriber', display: 'section', label: 'Subscriber', icon: 'user', props: ['account_id', 'subscriber'] },
    { key: 'contact', display: 'section', label: 'Contact Details', icon: 'type', props: ['contactInfo', 'first_name', 'last_name', 'address', 'city', 'state', 'zip', 'country', 'phone'] },
    { key: 'extra', display: 'section', label: 'Tags and Custom Fields', icon: 'tag', props: ['tags', 'custom_fields'] },
  ],
  props: {
    account_id: dripCommon.account_id,
    subscriber: dripCommon.subscriber,
    contactInfo: Property.MarkDown({
      value: 'Untouched fields are not sent, so Drip keeps their current value.',
      variant: MarkdownVariant.INFO,
    }),
    first_name: Property.ShortText({
      displayName: 'First Name',
      required: false,
      width: 'half',
    }),
    last_name: Property.ShortText({
      displayName: 'Last Name',
      required: false,
      width: 'half',
    }),
    address: Property.ShortText({
      displayName: 'Address',
      required: false,
    }),
    city: Property.ShortText({
      displayName: 'City',
      required: false,
      width: 'half',
    }),
    state: Property.ShortText({
      displayName: 'State / Region',
      required: false,
      width: 'half',
    }),
    zip: Property.ShortText({
      displayName: 'Postal Code',
      required: false,
      width: 'half',
    }),
    country: Property.ShortText({
      displayName: 'Country',
      required: false,
      width: 'half',
    }),
    phone: Property.ShortText({
      displayName: 'Phone',
      required: false,
    }),
    tags: dripCommon.tags,
    custom_fields: dripCommon.custom_fields,
  },
  outputSchema: dripOutputSchemas.legacySubscribersResponse,
  async run({ auth, propsValue }) {
    return await dripApi.send<Record<string, unknown>>({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: `${dripApi.accountPath(propsValue.account_id)}/subscribers`,
      operation: 'create or update subscriber',
      body: {
        subscribers: [
          {
            email: propsValue.subscriber,
            tags: propsValue.tags,
            custom_fields: propsValue.custom_fields,
            country: propsValue.country,
            address1: propsValue.address,
            city: propsValue.city,
            state: propsValue.state,
            zip: propsValue.zip,
            phone: propsValue.phone,
            first_name: propsValue.first_name,
            last_name: propsValue.last_name,
          },
        ],
      },
    });
  },
});
