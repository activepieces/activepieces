import { createAction, Property } from '@activepieces/pieces-framework';
import { twentyAuth } from '../auth';
import { twentyApi } from '../common/api';
import { createCompanyOutputSchema } from '../output-schemas';

export const createCompanyAction = createAction({
  auth: twentyAuth,
  name: 'create_company',
  outputSchema: createCompanyOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Company',
  description: 'Creates a new company record in Twenty CRM.',
  audience: 'human',
  aiMetadata: { description: 'Creates a new company in Twenty CRM. Use when adding an organization to the CRM; company name is required, with optional domain, address, and employee count. Not idempotent: each call inserts a new record with no de-duplication, so repeated calls create duplicate companies.', idempotent: false },
  props: {
    name: Property.ShortText({
      displayName: 'Company Name',
      placeholder: 'Acme Inc',
      required: true,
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
      key: 'company',
      display: 'section',
      label: 'Company',
      icon: 'users',
      props: ['name', 'domainName'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Details',
      icon: 'text',
      props: ['address', 'employees'],
    },
  ],
  async run(context) {
    const { name, domainName, address, employees } = context.propsValue;

    return await twentyApi.createCompany({
      auth: context.auth,
      name,
      domainName,
      address,
      employees,
    });
  },
});
