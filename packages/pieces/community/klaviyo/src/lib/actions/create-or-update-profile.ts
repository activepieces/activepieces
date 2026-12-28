import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { klaviyoAuth } from '../common/auth';
import { isRecord, klaviyoApi } from '../common/client';
import { klaviyoInputs } from '../common/ai-props';
import { klaviyoOutputSchemas } from '../common/output-schemas';

const CLEARABLE_FIELDS: { value: ClearableField; label: string }[] = [
  { value: 'first_name', label: 'First Name' },
  { value: 'last_name', label: 'Last Name' },
  { value: 'organization', label: 'Organization' },
  { value: 'locale', label: 'Locale' },
  { value: 'title', label: 'Job Title' },
  { value: 'image', label: 'Image URL' },
  { value: 'address1', label: 'Address 1' },
  { value: 'address2', label: 'Address 2' },
  { value: 'city', label: 'City' },
  { value: 'country', label: 'Country' },
  { value: 'region', label: 'Region/State' },
  { value: 'zip', label: 'Zip Code' },
  { value: 'timezone', label: 'Timezone' },
  { value: 'ip', label: 'IP Address' },
  { value: 'latitude', label: 'Latitude' },
  { value: 'longitude', label: 'Longitude' },
];

const LOCATION_FIELDS: ClearableField[] = ['address1', 'address2', 'city', 'country', 'region', 'zip', 'timezone', 'ip', 'latitude', 'longitude'];

export const createOrUpdateProfile = createAction({
  auth: klaviyoAuth,
  name: 'create_or_update_profile',
  classification: 'WRITE',
  displayName: 'Create or Update Profile',
  description: 'Create a profile, or update the existing one with the same email, phone number, external ID or profile ID. Fields you leave empty keep their current values. Does not change marketing consent.',
  audience: 'both',
  aiMetadata: {
    description: 'Upserts a Klaviyo profile: matches an existing profile by Profile ID, email, phone number or external ID and updates only the fields given, or creates a new profile when none matches. Use this to add or edit a person; it never changes email/SMS marketing consent (use Subscribe Profile to Marketing for that). To erase a field, name it in Fields to Clear and leave it empty; empty fields otherwise keep their value. Returns the profile and created=true when a new profile was made. When Profile ID is given, the email, phone number and external ID are written onto that profile even if another profile already uses them, which can leave two profiles with the same email. Idempotent: repeating it leaves the same profile in the same state.',
    idempotent: true,
  },
  outputSchema: klaviyoOutputSchemas.upsertProfile,
  props: {
    upsert_info: Property.MarkDown({
      value: 'Updates the profile that matches the Profile ID, Email, Phone Number or External ID, or creates one. Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    profile_id: Property.ShortText({
      displayName: 'Profile ID',
      description: 'The profile to update. Find it with Find Profile by Email/Phone.',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'jane@example.com',
      required: false,
      width: 'half',
    }),
    phone_number: Property.ShortText({
      displayName: 'Phone Number',
      description: 'E.164 format, with country code.',
      placeholder: '+15005550006',
      required: false,
      width: 'half',
    }),
    external_id: Property.ShortText({
      displayName: 'External ID',
      description: 'Your own ID for this person, from another system.',
      required: false,
    }),
    first_name: Property.ShortText({
      displayName: 'First Name',
      placeholder: 'Jane',
      required: false,
      width: 'half',
    }),
    last_name: Property.ShortText({
      displayName: 'Last Name',
      placeholder: 'Doe',
      required: false,
      width: 'half',
    }),
    organization: Property.ShortText({
      displayName: 'Organization',
      placeholder: 'Acme Inc.',
      required: false,
      width: 'half',
    }),
    title: Property.ShortText({
      displayName: 'Job Title',
      placeholder: 'Marketing Manager',
      required: false,
      width: 'half',
    }),
    locale: Property.ShortText({
      displayName: 'Locale',
      description: 'Language tag (IETF BCP 47).',
      placeholder: 'en-US',
      required: false,
    }),
    image: Property.ShortText({
      displayName: 'Image URL',
      placeholder: 'https://example.com/jane.jpg',
      required: false,
    }),
    custom_properties: Property.Object({
      displayName: 'Custom Properties',
      description: 'Merged into the profile; keys you leave out keep their values.',
      required: false,
    }),
    address1: Property.ShortText({
      displayName: 'Address 1',
      placeholder: '123 Main St',
      required: false,
    }),
    address2: Property.ShortText({
      displayName: 'Address 2',
      placeholder: 'Suite 400',
      required: false,
    }),
    city: Property.ShortText({
      displayName: 'City',
      placeholder: 'New York',
      required: false,
      width: 'half',
    }),
    region: Property.ShortText({
      displayName: 'Region/State',
      placeholder: 'NY',
      required: false,
      width: 'half',
    }),
    zip: Property.ShortText({
      displayName: 'Zip Code',
      placeholder: '10001',
      required: false,
      width: 'half',
    }),
    country: Property.ShortText({
      displayName: 'Country',
      description: '2-letter ISO country code.',
      placeholder: 'US',
      required: false,
      width: 'half',
    }),
    timezone: Property.ShortText({
      displayName: 'Timezone',
      description: 'IANA timezone name.',
      placeholder: 'America/New_York',
      required: false,
      width: 'half',
    }),
    ip: Property.ShortText({
      displayName: 'IP Address',
      placeholder: '192.0.2.1',
      required: false,
      width: 'half',
    }),
    latitude: Property.Number({
      displayName: 'Latitude',
      description: 'Decimal degrees.',
      required: false,
      width: 'half',
    }),
    longitude: Property.Number({
      displayName: 'Longitude',
      description: 'Decimal degrees.',
      required: false,
      width: 'half',
    }),
    clear_fields: Property.StaticMultiSelectDropdown({
      displayName: 'Fields to Clear',
      description: 'Fields to erase. Leave them empty above.',
      required: false,
      options: {
        options: CLEARABLE_FIELDS,
      },
    }),
    include_subscriptions: klaviyoInputs.yesNoProp({
      displayName: 'Include Subscriptions',
      description: 'Yes adds subscription status to the step output.',
      advanced: true,
    }),
  },
  propertyGroups: [
    {
      key: 'identify',
      display: 'section',
      label: 'Identifiers',
      icon: 'user',
      props: ['upsert_info', 'profile_id', 'email', 'phone_number', 'external_id'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Details',
      icon: 'type',
      props: ['first_name', 'last_name', 'organization', 'title', 'locale', 'image', 'custom_properties'],
    },
    {
      key: 'address',
      display: 'section',
      label: 'Address',
      icon: 'location',
      props: ['address1', 'address2', 'city', 'region', 'zip', 'country', 'timezone', 'ip', 'latitude', 'longitude'],
    },
    {
      key: 'erase',
      display: 'section',
      label: 'Erase Fields',
      icon: 'trash',
      props: ['clear_fields'],
    },
  ],
  async run({ auth, propsValue }) {
    const profileId = klaviyoInputs.optionalText(propsValue.profile_id);
    const attributes = klaviyoInputs.profileAttributes(propsValue);
    if (profileId === undefined && attributes['email'] === undefined && attributes['phone_number'] === undefined && attributes['external_id'] === undefined) {
      throw new Error('Provide at least one of Profile ID, Email, Phone Number or External ID.');
    }
    applyClearFields({ attributes, clear: propsValue.clear_fields, input: propsValue });
    const includeSubscriptions = klaviyoInputs.yesNo({ value: propsValue.include_subscriptions, label: 'Include Subscriptions' });
    const response = await klaviyoApi.send({
      auth,
      method: HttpMethod.POST,
      path: '/profile-import',
      query: { 'additional-fields[profile]': includeSubscriptions ? 'subscriptions' : undefined },
      body: {
        data: {
          type: 'profile',
          ...(profileId === undefined ? {} : { id: profileId }),
          attributes,
        },
      },
    });
    const body = isRecord(response.body) ? response.body : {};
    return { ...body, created: response.status === 201 };
  },
});

function applyClearFields({ attributes, clear, input }: { attributes: Record<string, unknown>; clear: unknown; input: Record<string, unknown> }): void {
  if (clear === undefined || clear === null) {
    return;
  }
  const picked = Array.isArray(clear) ? clear.map(String) : [String(clear)];
  const location = isRecord(attributes['location']) ? { ...attributes['location'] } : {};
  for (const name of picked) {
    const field = CLEARABLE_FIELDS.find((item) => item.value === name);
    if (field === undefined) {
      throw new Error(`Fields to Clear has an unknown field: ${name}.`);
    }
    const value = input[field.value];
    if (value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '')) {
      throw new Error(`${field.label} is filled and also picked under Fields to Clear. Empty the field or remove it from Fields to Clear.`);
    }
    if (LOCATION_FIELDS.includes(field.value)) {
      location[field.value] = null;
    } else {
      attributes[field.value] = null;
    }
  }
  if (Object.keys(location).length > 0) {
    attributes['location'] = location;
  }
}

type ClearableField = 'first_name' | 'last_name' | 'organization' | 'locale' | 'title' | 'image' | 'address1' | 'address2' | 'city' | 'country' | 'region' | 'zip' | 'timezone' | 'ip' | 'latitude' | 'longitude';
