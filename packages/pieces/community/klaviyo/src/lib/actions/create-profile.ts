import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { klaviyoAuth } from '../common/auth';
import { duplicateProfileId, KlaviyoApiError, klaviyoApi } from '../common/client';
import { klaviyoInputs } from '../common/ai-props';
import { klaviyoOutputSchemas } from '../common/output-schemas';

export const createProfile = createAction({
  auth: klaviyoAuth,
  name: 'createProfile',
  classification: 'WRITE',
  displayName: 'Create Profile',
  description: 'Add a new profile. Fails if a profile with the same email, phone number or external ID already exists; use Create or Update Profile to upsert.',
  audience: 'human',
  aiMetadata: {
    description: 'Creates a new profile (contact) in Klaviyo with identity, location, and custom-property attributes. Fails with HTTP 409 and the existing profile ID when the email, phone number or external ID is already in use. Does not change marketing consent. Not idempotent.',
    idempotent: false,
  },
  outputSchema: klaviyoOutputSchemas.rawProfile,
  props: {
    identify_info: Property.MarkDown({
      value: 'Provide at least one of Email, Phone Number or External ID. If a profile already uses one, this step fails: use Create or Update Profile instead.',
      variant: MarkdownVariant.INFO,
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
      description: 'Key-value pairs saved on the profile.',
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
      key: 'identify',
      display: 'section',
      label: 'Identifiers',
      icon: 'user',
      props: ['identify_info', 'email', 'phone_number', 'external_id'],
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
  ],
  async run({ auth, propsValue }) {
    const attributes = klaviyoInputs.profileAttributes(propsValue);
    if (attributes['email'] === undefined && attributes['phone_number'] === undefined && attributes['external_id'] === undefined) {
      throw new Error(
        'At least one identifier is required: email, phone_number, or external_id'
      );
    }
    const additionalFields = [
      propsValue.include_subscriptions ? 'subscriptions' : undefined,
      propsValue.include_predictive_analytics ? 'predictive_analytics' : undefined,
    ].filter((field): field is string => field !== undefined);
    try {
      const response = await klaviyoApi.send({
        auth,
        method: HttpMethod.POST,
        path: '/profiles',
        query: { 'additional-fields[profile]': additionalFields.join(',') },
        body: { data: { type: 'profile', attributes } },
      });
      return response.body;
    } catch (error) {
      if (error instanceof KlaviyoApiError && error.status === 409) {
        const existingId = duplicateProfileId(error.responseBody);
        throw new KlaviyoApiError({
          method: HttpMethod.POST,
          path: '/profiles',
          status: 409,
          responseBody: error.responseBody,
          hint: existingId === undefined
            ? 'A profile with this identifier already exists. Use Update Profile or Create or Update Profile instead.'
            : `A profile with this identifier already exists (profile ID ${existingId}). Use Update Profile or Create or Update Profile instead.`,
        });
      }
      throw error;
    }
  },
});
