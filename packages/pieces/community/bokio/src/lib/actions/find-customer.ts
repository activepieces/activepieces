import { createAction, Property } from '@activepieces/pieces-framework';
import { bokioAuth } from '../common/auth';
import { HttpMethod } from '@activepieces/pieces-common';
import { bokioClient } from '../common/client';
import { bokioBuilders } from '../common/builders';
import { bokioSchemas } from '../common/schemas';
import { bokioProps } from '../common/props';

export const findCustomer = createAction({
  auth: bokioAuth,
  name: 'findCustomer',
  classification: 'SEARCH',
  displayName: 'Find Customer',
  description: 'Find customers in Bokio by filtering and pagination',
  audience: 'both',
  aiMetadata: { description: 'Lists customers in a Bokio company, one page at a time, optionally filtered by name, type, VAT number or organization number. Match is equals (exact, default) or contains (case-insensitive substring). For filterType type the value is company or private. Give filterType and filterValue together, or neither to list all customers. Returns items plus totalItems, totalPages and currentPage; pageSize is 1 to 100. Use it to find a customer id. Read-only.', idempotent: true },
  outputSchema: bokioSchemas.customerPage,
  props: {
    filterType: Property.StaticDropdown({
      displayName: 'Filter Type',
      description: 'Type of filter to use',
      required: false,
      options: {
        options: [
          { label: 'Name', value: 'name' },
          { label: 'Type', value: 'type' },
          { label: 'VAT Number', value: 'vatNumber' },
          { label: 'Organization Number', value: 'orgNumber' },
        ],
      },
    }),
    filterValue: Property.ShortText({
      displayName: 'Filter Value',
      description: 'Set together with Filter Type. For Type: company or private.',
      required: false,
    }),
    operator: Property.StaticDropdown({
      displayName: 'Match',
      description: 'Equals (exact, default) or contains (ignores case)',
      required: false,
      options: {
        options: [
          { label: 'Equals', value: 'equals' },
          { label: 'Contains', value: 'contains' },
        ],
      },
    }),
    ...bokioProps.pageProps(),
  },
  async run(context) {
    const { filterType, operator, page, pageSize } = context.propsValue;
    const filterValue = bokioBuilders.optionalText(context.propsValue.filterValue);
    if (filterType && !filterValue) {
      throw new Error('Filter Value is empty. Fill it in, or clear Filter Type to list all customers.');
    }
    if (filterValue && !filterType) {
      throw new Error('Choose a Filter Type for the Filter Value, or clear both to list all customers.');
    }
    const query =
      filterType && filterValue
        ? bokioClient.buildFilter([
            {
              field: filterType,
              operator: operator === 'contains' ? '~' : '==',
              value: filterValue,
            },
          ])
        : undefined;
    const body = await bokioClient.request<unknown>({
      auth: context.auth.props,
      method: HttpMethod.GET,
      path: '/customers',
      operation: 'find customers',
      queryParams: bokioClient.listParams({ page, pageSize, query }),
    });
    return bokioClient.normalizePage<unknown>(body);
  },
});
