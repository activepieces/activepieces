import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { twentyAuth } from '../auth';
import { twentyApi } from '../common/api';
import { updateCompanyOutputSchema } from '../output-schemas';

export const updateCompanyAction = createAction({
  auth: twentyAuth,
  name: 'update_company',
  outputSchema: updateCompanyOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Company',
  description: 'Updates an existing company record in Twenty CRM.',
  audience: 'human',
  aiMetadata: { description: 'Updates an existing company in Twenty CRM, identified by the required company ID (resolve it first with Find Company). Patches only the supplied name, domain, address, and/or employee count; if no fields are given it simply returns the current record. Idempotent: targets a fixed ID and re-applying the same field values leaves the record unchanged.', idempotent: true },
  props: {
    companyId: Property.ShortText({
      displayName: 'Company ID',
      description: 'From Find Company or the New Company trigger.',
      placeholder: '3f0c2a9e-5b1d-4c7a-9e21-8d4f6b2c1a70',
      required: true,
    }),
    changesInfo: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Company Name',
      placeholder: 'Acme Inc',
      required: false,
    }),
    domainName: Property.ShortText({
      displayName: 'Domain Name',
      description: 'Website domain in lowercase, without https:// or www.',
      placeholder: 'acme.com',
      required: false,
    }),
    address: Property.ShortText({
      displayName: 'Address',
      description: 'Saved as the street line of the address.',
      placeholder: '123 Main St',
      required: false,
    }),
    employees: Property.Number({
      displayName: 'Number of Employees',
      description: 'Leave empty unless your companies have this field, or the step fails.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Company to update',
      icon: 'users',
      props: ['companyId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['changesInfo', 'name', 'domainName', 'address', 'employees'],
    },
  ],
  async run(context) {
    const { companyId, name, domainName, address, employees } =
      context.propsValue;

    return await twentyApi.updateCompany({
      auth: context.auth,
      companyId,
      name,
      domainName,
      address,
      employees,
    });
  },
});
