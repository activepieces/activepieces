import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { freshsalesProps } from '../common/props';
import { freshsalesRecords } from '../common/records';
import { contactOutputSchema } from '../output-schemas';

export const updateContact = createAction({
  auth: freshsalesAuth,
  name: 'update_contact',
  displayName: 'Update Contact',
  description: 'Update fields of an existing contact',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Updates an existing Freshsales contact by its numeric ID. Only the fields you provide are changed; empty fields are left as they are. Returns the updated contact. Idempotent: repeating the call with the same values gives the same result.',
    idempotent: true,
  },
  outputSchema: contactOutputSchema,
  propertyGroups: [
    {
      key: 'record',
      label: 'Contact to Update',
      icon: 'user',
      display: 'section',
      props: ['contact_id'],
    },
    {
      key: 'changes',
      label: 'Changes',
      icon: 'text',
      display: 'section',
      props: ['empty_fields_info', 'email', 'first_name', 'last_name', 'job_title', 'work_number', 'mobile_number'],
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
    contact_id: Property.ShortText({
      displayName: 'Contact ID',
      description: 'Use the ID from a Find Contact by Email or trigger step',
      placeholder: '16000123456',
      required: true,
    }),
    empty_fields_info: Property.MarkDown({
      value: 'Empty fields keep their current value.',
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
    job_title: Property.ShortText({
      displayName: 'Job Title',
      placeholder: 'Marketing Manager',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Primary email address of the contact',
      placeholder: 'jane@acme.com',
      required: false,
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
      description: 'Account to make primary; other linked accounts are kept',
      placeholder: '16000123456',
      required: false,
    }),
    custom_fields: freshsalesProps.customFields(),
  },
  async run(context) {
    const contactId = freshsalesClient.requireId({ value: context.propsValue.contact_id, field: 'Contact ID' });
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
    if (Object.keys(contact).length === 0) {
      throw new Error('Provide at least one field to update.');
    }
    const primaryAccountId = freshsalesClient.toId({
      value: context.propsValue.sales_account_id,
      field: 'Account ID',
    });
    if (primaryAccountId !== undefined) {
      const current = await freshsalesClient.request<unknown>({
        auth: context.auth,
        method: HttpMethod.GET,
        path: `/api/contacts/${contactId}`,
        query: { include: 'sales_accounts' },
      });
      contact['sales_accounts'] = freshsalesRecords.mergeSalesAccounts({
        existingIds: freshsalesRecords.readSalesAccountIds(current),
        primaryId: primaryAccountId,
      });
    }
    const response = await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.PUT,
      path: `/api/contacts/${contactId}`,
      query: { include: freshsalesRecords.RECORD_INCLUDES.contacts },
      body: { contact },
    });
    return freshsalesRecords.shapeContact(
      freshsalesClient.unwrap({ body: response, key: 'contact' })
    );
  },
});
