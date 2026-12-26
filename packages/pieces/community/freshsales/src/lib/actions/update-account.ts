import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { freshsalesProps } from '../common/props';
import { freshsalesRecords } from '../common/records';
import { accountOutputSchema } from '../output-schemas';

export const updateAccount = createAction({
  auth: freshsalesAuth,
  name: 'update_account',
  displayName: 'Update Account',
  description: 'Update fields of an existing account',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Updates an existing Freshsales account by numeric ID. Only the fields you provide are changed. Returns the updated account. Idempotent: repeating the call with the same values gives the same result.',
    idempotent: true,
  },
  outputSchema: accountOutputSchema,
  propertyGroups: [
    {
      key: 'record',
      label: 'Account to Update',
      icon: 'users',
      display: 'section',
      props: ['sales_account_id'],
    },
    {
      key: 'changes',
      label: 'Changes',
      icon: 'text',
      display: 'section',
      props: ['empty_fields_info', 'name', 'website', 'phone'],
    },
    {
      key: 'address',
      label: 'Address',
      icon: 'location',
      display: 'section',
      props: ['address', 'city', 'state', 'zipcode', 'country'],
    },
    {
      key: 'company',
      label: 'Company Details',
      icon: 'file',
      display: 'section',
      props: ['industry_type_id', 'business_type_id', 'number_of_employees', 'annual_revenue', 'parent_sales_account_id'],
    },
    {
      key: 'ownership',
      label: 'Ownership',
      icon: 'user',
      display: 'section',
      props: ['owner_id', 'territory_id'],
    },
  ],
  props: {
    sales_account_id: Property.ShortText({
      displayName: 'Account ID',
      description: 'Use the ID from a Find Account by Name or trigger step',
      placeholder: '16000123456',
      required: true,
    }),
    empty_fields_info: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'Acme Inc',
      required: false,
    }),
    website: Property.ShortText({
      displayName: 'Website',
      placeholder: 'https://acme.com',
      required: false,
    }),
    phone: Property.ShortText({
      displayName: 'Phone',
      placeholder: '+1 555 0100',
      required: false,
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
    industry_type_id: freshsalesProps.industryType(),
    business_type_id: freshsalesProps.businessType(),
    number_of_employees: Property.Number({
      displayName: 'Number of Employees',
      required: false,
      width: 'half',
    }),
    annual_revenue: Property.Number({
      displayName: 'Annual Revenue',
      required: false,
      width: 'half',
    }),
    owner_id: freshsalesProps.owner({ required: false }),
    territory_id: freshsalesProps.territory(),
    parent_sales_account_id: Property.ShortText({
      displayName: 'Parent Account ID',
      description: 'The company this account belongs to. Use its account ID',
      placeholder: '16000123456',
      required: false,
    }),
    custom_fields: freshsalesProps.customFields(),
  },
  async run(context) {
    const id = freshsalesClient.requireId({ value: context.propsValue.sales_account_id, field: 'Account ID' });
    const salesAccount = freshsalesRecords.buildAccountBody({
      name: context.propsValue.name,
      website: context.propsValue.website,
      phone: context.propsValue.phone,
      address: context.propsValue.address,
      city: context.propsValue.city,
      state: context.propsValue.state,
      zipcode: context.propsValue.zipcode,
      country: context.propsValue.country,
      industry_type_id: context.propsValue.industry_type_id,
      business_type_id: context.propsValue.business_type_id,
      number_of_employees: context.propsValue.number_of_employees,
      annual_revenue: context.propsValue.annual_revenue,
      owner_id: context.propsValue.owner_id,
      territory_id: context.propsValue.territory_id,
      parent_sales_account_id: context.propsValue.parent_sales_account_id,
      custom_fields: context.propsValue.custom_fields,
    });
    if (Object.keys(salesAccount).length === 0) {
      throw new Error('Provide at least one field to update.');
    }
    const response = await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.PUT,
      path: `/api/sales_accounts/${id}`,
      query: { include: freshsalesRecords.RECORD_INCLUDES.sales_accounts },
      body: { sales_account: salesAccount },
    });
    return freshsalesClient.unwrap({ body: response, key: 'sales_account' });
  },
});
