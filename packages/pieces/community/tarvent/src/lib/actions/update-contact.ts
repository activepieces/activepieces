import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventClient } from '../common/client';
import { tarventOutputSchemas } from '../output-schemas';

const TEXT_FIELDS: { key: string; label: string; max: number }[] = [
  { key: 'firstName', label: 'First Name', max: 100 },
  { key: 'lastName', label: 'Last Name', max: 100 },
  { key: 'streetAddress', label: 'Street Address', max: 100 },
  { key: 'streetAddress2', label: 'Street Address 2', max: 50 },
  { key: 'addressLocality', label: 'City', max: 100 },
  { key: 'addressRegion', label: 'State or Region', max: 100 },
  { key: 'postalCode', label: 'Postal Code', max: 15 },
  { key: 'addressCountry', label: 'Country', max: 100 },
  { key: 'language', label: 'Language', max: 20 },
  { key: 'timeZone', label: 'Time Zone', max: 100 },
];

export const updateContact = createAction({
  auth: tarventAuth,
  name: 'tarvent_update_contact',
  classification: 'WRITE',
  displayName: 'Update Contact',
  description: 'Updates fields of an existing contact by its ID. Fields left empty are not changed (Tarvent does not clear fields through the API).',
  audience: 'human',
  aiMetadata: {
    description:
      'Partially updates an existing Tarvent contact identified by audience ID and contact ID: only the fields you pass change; Tarvent cannot blank a field through this API, so empty values are ignored. Can change the contact\'s email address. Use this when you already have the contact ID; to create a contact or upsert by email use Create/Update Contact, and use the tag, group and status actions for those. Fails if the contact does not exist. Returns the updated contact. Idempotent: the same input sets the same values.',
    idempotent: true,
  },
  outputSchema: tarventOutputSchemas.contact,
  props: {
    audienceId: tarventCommon.audienceId(true, 'Audience the contact belongs to.'),
    contactId: tarventCommon.contactId,
    changes_note: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    email: Property.ShortText({ displayName: 'New Email', description: 'Changes the contact\'s email address.', required: false }),
    firstName: Property.ShortText({ displayName: 'First Name', required: false, width: 'half' }),
    lastName: Property.ShortText({ displayName: 'Last Name', required: false, width: 'half' }),
    language: Property.ShortText({ displayName: 'Language', description: 'A culture code such as en-US, or Auto.', placeholder: 'en-US', required: false }),
    timeZone: Property.ShortText({ displayName: 'Time Zone', description: 'An IANA time zone such as America/Denver, or Auto.', placeholder: 'America/Denver', required: false }),
    streetAddress: Property.ShortText({ displayName: 'Street Address', required: false, width: 'half' }),
    streetAddress2: Property.ShortText({ displayName: 'Street Address 2', required: false, width: 'half' }),
    addressLocality: Property.ShortText({ displayName: 'City', required: false, width: 'half' }),
    addressRegion: Property.ShortText({ displayName: 'State or Region', required: false, width: 'half' }),
    postalCode: Property.ShortText({ displayName: 'Postal Code', required: false, width: 'half' }),
    addressCountry: Property.ShortText({ displayName: 'Country', required: false, width: 'half' }),
  },
  propertyGroups: [
    {
      key: 'contact',
      display: 'section',
      label: 'Contact',
      icon: 'user',
      props: ['audienceId', 'contactId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['changes_note', 'email', 'firstName', 'lastName', 'language', 'timeZone'],
    },
    {
      key: 'address',
      display: 'section',
      label: 'Address',
      icon: 'location',
      props: ['streetAddress', 'streetAddress2', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry'],
    },
  ],
  async run(context) {
    const p = context.propsValue;
    const audienceId = tarventCommon.requireText({ value: p.audienceId, label: 'Audience' });
    const id = tarventCommon.requireText({ value: p.contactId, label: 'Contact ID' });
    const values: Record<string, unknown> = p;
    const set = Object.fromEntries(
      TEXT_FIELDS.flatMap((f) => {
        const value = tarventCommon.trimmed(values[f.key]);
        if (value === undefined) return [];
        tarventCommon.checkLength({ value, label: f.label, max: f.max });
        return [[f.key, value]];
      }),
    );
    const email = tarventCommon.trimmed(p.email);
    tarventCommon.checkLength({ value: email, label: 'New Email', max: 320 });
    if (Object.keys(set).length === 0 && email === undefined) {
      throw new Error('Nothing to update. Set at least one field.');
    }
    return tarventClient.updateContact({
      auth: context.auth.props,
      input: { id, audienceId, ...set, ...(email ? { email } : {}) },
    });
  },
});
