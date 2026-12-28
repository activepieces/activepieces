import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { profileIdDropdown, countryCode } from '../common/props';
import { HttpMethod } from '@activepieces/pieces-common';
import { klaviyoAuth } from '../common/auth';
import { klaviyoApi, pathFor } from '../common/client';
import { klaviyoInputs } from '../common/ai-props';
import { klaviyoOutputSchemas } from '../common/output-schemas';

const CLEARABLE_FIELDS: { value: string; label: string }[] = [
  { value: 'email', label: 'Email' },
  { value: 'phone_number', label: 'Phone Number' },
  { value: 'external_id', label: 'External ID' },
  { value: 'anonymous_id', label: 'Anonymous ID' },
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

export const updateProfile = createAction({
  auth: klaviyoAuth,
  name: 'updateProfile',
  classification: 'WRITE',
  displayName: 'Update Profile',
  description: "Update an existing profile's details.",
  audience: 'human',
  aiMetadata: {
    description: 'Updates an existing Klaviyo profile by its profile ID, overwriting only the supplied identity, location, and custom-property fields; blank fields keep their value and fields listed in Fields to Clear are erased. Does not change marketing consent. Idempotent: re-running with the same input leaves the profile in the same state.',
    idempotent: true,
  },
  outputSchema: klaviyoOutputSchemas.rawProfile,
  props: {
    update_info: Property.MarkDown({
      value: 'Fields you leave empty keep their current value. To erase one, pick it in Fields to Clear.',
      variant: MarkdownVariant.INFO,
    }),
    profile_id: profileIdDropdown,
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
      width: 'half',
    }),
    anonymous_id: Property.ShortText({
      displayName: 'Anonymous ID',
      description: 'Anonymous identifier for the profile',
      required: false,
      width: 'half',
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
    country: countryCode,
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
    include_subscriptions: Property.Checkbox({
      displayName: 'Include Subscriptions',
      description: 'Adds subscription status to the step output.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
    include_predictive_analytics: Property.Checkbox({
      displayName: 'Include Predictive Analytics',
      description: 'Adds predictive analytics to the step output.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    {
      key: 'profile',
      display: 'section',
      label: 'Profile to Update',
      icon: 'user',
      props: ['update_info', 'profile_id'],
    },
    {
      key: 'identify',
      display: 'section',
      label: 'Identifiers',
      icon: 'user',
      props: ['email', 'phone_number', 'external_id', 'anonymous_id'],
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
    const profileId = klaviyoInputs.requireText({ value: propsValue.profile_id, label: 'Profile' });
    const attributes: Record<string, unknown> = {};
    const toClear = new Set((propsValue.clear_fields ?? []).map(String));
    const textFields: UpdateTextField[] = ['email', 'phone_number', 'external_id', 'anonymous_id', 'first_name', 'last_name', 'organization', 'locale', 'title', 'image'];
    for (const field of textFields) {
      const value = propsValue[field];
      checkNotBoth({ field, value, toClear });
      if (toClear.has(field)) {
        attributes[field] = null;
      } else if (hasValue(value)) {
        attributes[field] = value;
      }
    }
    const location: Record<string, unknown> = {};
    const locationFields: UpdateLocationField[] = ['address1', 'address2', 'city', 'country', 'region', 'zip', 'timezone', 'ip', 'latitude', 'longitude'];
    for (const field of locationFields) {
      const value = propsValue[field];
      checkNotBoth({ field, value, toClear });
      if (typeof value === 'number' && !Number.isFinite(value)) {
        throw new Error(`${field === 'latitude' ? 'Latitude' : field === 'longitude' ? 'Longitude' : field} must be a number.`);
      }
      if (toClear.has(field)) {
        location[field] = null;
      } else if (hasValue(value)) {
        location[field] = value;
      }
    }
    if (Object.keys(location).length > 0) {
      attributes['location'] = location;
    }
    if (propsValue.custom_properties !== undefined) {
      attributes['properties'] = propsValue.custom_properties;
    }
    const additionalFields = [
      propsValue.include_subscriptions ? 'subscriptions' : undefined,
      propsValue.include_predictive_analytics ? 'predictive_analytics' : undefined,
    ].filter((field): field is string => field !== undefined);
    const response = await klaviyoApi.send({
      auth,
      method: HttpMethod.PATCH,
      path: pathFor(['profiles', profileId]),
      query: { 'additional-fields[profile]': additionalFields.join(',') },
      body: { data: { type: 'profile', id: profileId, attributes } },
    });
    return response.body;
  },
});

function checkNotBoth({ field, value, toClear }: { field: string; value: unknown; toClear: Set<string> }): void {
  if (toClear.has(field) && hasValue(value)) {
    const label = CLEARABLE_FIELDS.find((item) => item.value === field)?.label ?? field;
    throw new Error(`${label} is filled and also picked under Fields to Clear. Empty the field or remove it from Fields to Clear.`);
  }
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '');
}

type UpdateTextField = 'email' | 'phone_number' | 'external_id' | 'anonymous_id' | 'first_name' | 'last_name' | 'organization' | 'locale' | 'title' | 'image';

type UpdateLocationField = 'address1' | 'address2' | 'city' | 'country' | 'region' | 'zip' | 'timezone' | 'ip' | 'latitude' | 'longitude';
