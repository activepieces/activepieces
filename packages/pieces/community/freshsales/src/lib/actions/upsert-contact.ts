import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { freshsalesProps } from '../common/props';
import { freshsalesRecords } from '../common/records';
import { contactOutputSchema } from '../output-schemas';

export const upsertContact = createAction({
  auth: freshsalesAuth,
  name: 'upsert_contact',
  displayName: 'Create or Update Contact',
  description: 'Update the contact with this email, or create it',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a contact, or updates the existing contact that has the same email address (Freshsales upsert keyed on emails). Use this instead of Create Contact when the contact may already exist. Idempotent: a second call with the same email updates the same contact and does not create a duplicate.',
    idempotent: true,
  },
  outputSchema: contactOutputSchema,
  propertyGroups: [
    {
      key: 'contact',
      label: 'Contact',
      icon: 'user',
      display: 'section',
      props: ['email', 'empty_fields_info', 'first_name', 'last_name', 'job_title', 'work_number', 'mobile_number'],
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
      description: 'Updates the contact with this email, or creates one if none exists',
      placeholder: 'jane@acme.com',
      required: true,
    }),
    empty_fields_info: Property.MarkDown({
      value: 'Empty fields are not sent to Freshsales.',
      variant: MarkdownVariant.INFO,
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
    });
    const email = String(contact['email'] ?? '');
    if (email.length === 0) {
      throw new Error('Email is required to create or update a contact.');
    }
    const response = await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/api/contacts/upsert',
      query: { include: freshsalesRecords.RECORD_INCLUDES.contacts },
      body: { unique_identifier: { emails: email }, contact },
    });
    return freshsalesRecords.shapeContact(
      freshsalesClient.unwrap({ body: response, key: 'contact' })
    );
  },
});
