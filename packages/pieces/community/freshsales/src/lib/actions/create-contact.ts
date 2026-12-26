import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { freshsalesProps } from '../common/props';
import { freshsalesRecords } from '../common/records';
import { createContactOutputSchema } from '../output-schemas';

export const freshSalesCreateContact = createAction({
  auth: freshsalesAuth,
  name: 'freshsales_create_contact',
  displayName: 'Create Contact',
  description: 'Add new contact in Freshsales CRM',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a new contact in Freshsales and returns it with its ID. Email is required; owner, territory, status, lifecycle stage and lead source take IDs from the dropdowns or the List Field Options tool; Account ID links the contact to an account as primary. Custom Fields is a JSON object keyed by cf_ API names. Not idempotent: each call creates a new contact; use Upsert Contact to avoid duplicates.',
    idempotent: false,
  },
  outputSchema: createContactOutputSchema,
  propertyGroups: [
    {
      key: 'contact',
      label: 'Contact',
      icon: 'user',
      display: 'section',
      props: ['email', 'first_name', 'last_name', 'job_title', 'work_number', 'mobile_number'],
    },
    {
      key: 'address',
      label: 'Address',
      icon: 'location',
      display: 'section',
      props: ['address', 'city', 'state', 'zipcode', 'country'],
    },
    {
      key: 'sales',
      label: 'Sales Details',
      icon: 'tag',
      display: 'section',
      props: ['owner_id', 'territory_id', 'lifecycle_stage_id', 'contact_status_id', 'lead_source_id', 'subscription_status', 'sales_account_id'],
    },
  ],
  props: {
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
    job_title: Property.ShortText({
      displayName: 'Job Title',
      placeholder: 'Marketing Manager',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Primary email address of the contact',
      placeholder: 'jane@acme.com',
      required: true,
    }),
    work_number: Property.ShortText({
      displayName: 'Work Number',
      placeholder: '+1 555 0100',
      required: false,
      width: 'half',
    }),
    mobile_number: Property.ShortText({
      displayName: 'Mobile Number',
      placeholder: '+1 555 0100',
      required: false,
      width: 'half',
    }),
    address: Property.ShortText({
      displayName: 'Address',
      placeholder: '12 Main Street',
      required: false,
    }),
    city: Property.ShortText({
      displayName: 'City',
      required: false,
      width: 'half',
    }),
    state: Property.ShortText({
      displayName: 'State',
      required: false,
      width: 'half',
    }),
    zipcode: Property.ShortText({
      displayName: 'Zip Code',
      required: false,
      width: 'half',
    }),
    country: Property.ShortText({
      displayName: 'Country',
      required: false,
      width: 'half',
    }),
    territory_id: freshsalesProps.territory(),
    owner_id: freshsalesProps.owner({ required: false }),
    subscription_status: Property.StaticDropdown({
      displayName: 'Subscription Status',
      description: 'Whether the contact receives your marketing emails',
      required: false,
      options: {
        disabled: false,
        options: freshsalesRecords.SUBSCRIPTION_STATUS_OPTIONS,
      },
    }),
    contact_status_id: freshsalesProps.contactStatus(),
    lifecycle_stage_id: freshsalesProps.lifecycleStage(),
    lead_source_id: freshsalesProps.leadSource(),
    sales_account_id: Property.ShortText({
      displayName: 'Account ID',
      description: 'Links the contact to this account as its primary account',
      placeholder: '16000123456',
      required: false,
    }),
    medium: Property.ShortText({
      displayName: 'Medium',
      description: 'Channel that brought in the contact',
      placeholder: 'email',
      required: false,
      advanced: true,
    }),
    campaign_id: freshsalesProps.campaign(),
    keyword: Property.ShortText({
      displayName: 'Keyword',
      description: 'Search words the contact used to find you',
      required: false,
      advanced: true,
    }),
    time_zone: Property.ShortText({
      displayName: 'Time Zone',
      description: 'Named the way Freshsales lists it',
      placeholder: 'Eastern Time (US & Canada)',
      required: false,
      advanced: true,
    }),
    facebook: Property.ShortText({
      displayName: 'Facebook',
      description: 'Facebook username of the contact',
      required: false,
      advanced: true,
    }),
    twitter: Property.ShortText({
      displayName: 'Twitter',
      description: 'Twitter username of the contact',
      required: false,
      advanced: true,
    }),
    linkedin: Property.ShortText({
      displayName: 'LinkedIn',
      description: 'LinkedIn profile of the contact',
      required: false,
      advanced: true,
    }),
    custom_fields: freshsalesProps.customFields(),
  },
  async run(context) {
    const contact = freshsalesRecords.buildContactBody({
      first_name: context.propsValue.first_name,
      last_name: context.propsValue.last_name,
      job_title: context.propsValue.job_title,
      email: context.propsValue.email,
      work_number: context.propsValue.work_number,
      mobile_number: context.propsValue.mobile_number,
      address: context.propsValue.address,
      city: context.propsValue.city,
      state: context.propsValue.state,
      zipcode: context.propsValue.zipcode,
      country: context.propsValue.country,
      territory_id: context.propsValue.territory_id,
      owner_id: context.propsValue.owner_id,
      subscription_status: context.propsValue.subscription_status,
      contact_status_id: context.propsValue.contact_status_id,
      lifecycle_stage_id: context.propsValue.lifecycle_stage_id,
      lead_source_id: context.propsValue.lead_source_id,
      sales_account_id: context.propsValue.sales_account_id,
      custom_fields: context.propsValue.custom_fields,
      medium: context.propsValue.medium,
      campaign_id: context.propsValue.campaign_id,
      keyword: context.propsValue.keyword,
      time_zone: context.propsValue.time_zone,
      facebook: context.propsValue.facebook,
      twitter: context.propsValue.twitter,
      linkedin: context.propsValue.linkedin,
    });
    const response = await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/api/contacts',
      query: { include: freshsalesRecords.RECORD_INCLUDES.contacts },
      body: { contact },
    });
    const created = freshsalesRecords.shapeContact(
      freshsalesClient.unwrap({ body: response, key: 'contact' })
    );
    return { ...created, contact: created };
  },
});
