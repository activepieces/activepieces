import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventClient } from '../common/client';
import { tarventOutputSchemas } from '../output-schemas';

export const createContact = createAction({
  auth: tarventAuth,
  name: 'tarvent_create_contact',
  classification: 'WRITE',
  displayName: 'Create or Update Contact',
  description: 'Creates a contact in an audience, or updates it if it already exists.',
  audience: 'human',
  aiMetadata: {
    description:
      'Upserts a contact into a Tarvent audience: creates it, or (when If Contact Exists is "Update") updates the existing one; with "Fail the Step" an existing contact fails the step. Tarvent finds the existing contact by the audience\'s own identifier, which is the email unless the audience uses a custom one. Group and tag assignments either replace or add to the current ones. Use this to add a subscriber or to set profile fields by email; to change a known contact by ID (for example its email address) use Update Contact. Empty text fields are not sent, so they never blank existing values. Returns the full contact record including its ID. Not idempotent: in add-only mode repeated calls keep adding groups and tags.',
    idempotent: false,
  },
  outputSchema: tarventOutputSchemas.contact,
  props: {
    audienceId: tarventCommon.audienceId(true, 'Audience to add the contact to.'),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Existing contacts are matched by email, unless the audience uses its own identifier.',
      required: true,
    }),
    updateAction: Property.StaticDropdown({
      displayName: 'If Contact Exists',
      description: 'What to do when the contact is already in the audience.',
      required: true,
      defaultValue: 'Update',
      display: 'cards',
      options: {
        options: [
          { label: 'Update', value: 'Update', description: 'Overwrite', icon: 'user' },
          { label: 'Fail the Step', value: 'ReturnError', description: 'Return error', icon: 'blank' },
        ],
      },
    }),
    fields_note: Property.MarkDown({
      value: 'When the contact exists, empty fields keep their current value. An empty Groups or Tags list set to Replace can remove the current ones.',
      variant: MarkdownVariant.INFO,
    }),
    audienceDataFields: tarventCommon.audienceDataFields,
    firstName: Property.ShortText({ displayName: 'First Name', required: false, width: 'half' }),
    lastName: Property.ShortText({ displayName: 'Last Name', required: false, width: 'half' }),
    streetAddress: Property.ShortText({ displayName: 'Street Address', required: false, width: 'half' }),
    streetAddress2: Property.ShortText({ displayName: 'Street Address 2', required: false, width: 'half' }),
    addressLocality: Property.ShortText({ displayName: 'City', required: false, width: 'half' }),
    addressRegion: Property.ShortText({ displayName: 'State or Region', required: false, width: 'half' }),
    postalCode: Property.ShortText({ displayName: 'Postal Code', required: false, width: 'half' }),
    addressCountry: Property.ShortText({ displayName: 'Country', required: false, width: 'half' }),
    groupIds: tarventCommon.audienceGroupIds(false, 'Groups to put the contact in.'),
    groupAction: Property.StaticDropdown({
      displayName: 'Group Mode',
      description: 'Empty adds to the current groups. Replace drops the others.',
      required: false,
      options: {
        options: [
          { label: 'Replace', value: 'Replace' },
          { label: 'Add only', value: 'Add' },
        ],
      },
    }),
    tagIds: tarventCommon.tagIds(false, 'Tags to add to the contact.'),
    tagAction: Property.StaticDropdown({
      displayName: 'Tag Mode',
      description: 'Empty adds to the current tags. Replace drops the others.',
      required: false,
      options: {
        options: [
          { label: 'Replace', value: 'Replace' },
          { label: 'Add only', value: 'Add' },
        ],
      },
    }),
  },
  propertyGroups: [
    {
      key: 'contact',
      display: 'section',
      label: 'Contact',
      icon: 'user',
      props: ['audienceId', 'email', 'updateAction', 'fields_note', 'audienceDataFields'],
    },
    {
      key: 'name_address',
      display: 'section',
      label: 'Name and Address',
      icon: 'location',
      props: ['firstName', 'lastName', 'streetAddress', 'streetAddress2', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry'],
    },
    {
      key: 'groups_tags',
      display: 'section',
      label: 'Groups and Tags',
      icon: 'tag',
      props: ['groupIds', 'groupAction', 'tagIds', 'tagAction'],
    },
  ],
  async run(context) {
    const p = context.propsValue;
    const audienceId = tarventCommon.requireText({ value: p.audienceId, label: 'Audience' });
    const email = tarventCommon.requireText({ value: p.email, label: 'Email' });
    const text = contactTextFields(p);
    tarventCommon.checkLength({ value: email, label: 'Email', max: 320 });
    for (const [key, value] of Object.entries(text)) {
      tarventCommon.checkLength({ value, label: TEXT_FIELD_LABELS[key] ?? key, max: key === 'postalCode' ? 15 : 100 });
    }
    const tags = Array.isArray(p.tagIds) ? p.tagIds.map(String) : undefined;
    const groupIds = Array.isArray(p.groupIds) ? p.groupIds.map(String) : undefined;
    const profile = tarventCommon.profileFromDataFields(p.audienceDataFields);
    return tarventClient.createContact({
      auth: context.auth.props,
      input: {
        ...text,
        email,
        audienceId,
        updateExisting: p.updateAction !== 'ReturnError',
        audienceGroupManagementType: p.groupAction === 'Replace' ? 'REPLACE_EXISTING' : 'ADD_NEW_GROUPS_ONLY',
        tagManagementType: p.tagAction === 'Replace' ? 'REPLACE_EXISTING' : 'ADD_NEW_TAGS_ONLY',
        ...(profile.length > 0 ? { profile } : {}),
        ...(tags && (tags.length > 0 || p.tagAction === 'Replace') ? { tags } : {}),
        ...(groupIds && (groupIds.length > 0 || p.groupAction === 'Replace') ? { groupIds } : {}),
        sendFormat: 'MULTIPART',
      },
    });
  },
});

function contactTextFields(p: Record<string, unknown>): Record<string, string> {
  const keys = ['firstName', 'lastName', 'streetAddress', 'streetAddress2', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry'];
  return Object.fromEntries(keys.flatMap((key) => {
    const value = tarventCommon.trimmed(p[key]);
    return value === undefined ? [] : [[key, value]];
  }));
}

const TEXT_FIELD_LABELS: Record<string, string> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  streetAddress: 'Street Address',
  streetAddress2: 'Street Address 2',
  addressLocality: 'City',
  addressRegion: 'State or Region',
  postalCode: 'Postal Code',
  addressCountry: 'Country',
};
