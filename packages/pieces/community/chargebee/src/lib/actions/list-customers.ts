import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';

import { chargebeeAuth } from '../auth';
import {
  chargebeeRequest,
  optionalTrimmed,
  parseListResponse,
  pickRecord,
  resolveLimit,
} from '../common/client';
import { listCustomersSchema } from '../common/output-schemas';

export const listCustomers = createAction({
  name: 'list_customers',
  classification: 'SEARCH',
  auth: chargebeeAuth,
  displayName: 'List Customers',
  description:
    'Find Chargebee customers by email, name or company, one page at a time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Search Chargebee customers with exact-match filters on email, first name, last name and company (all optional, combined with AND). Use to find a customer ID from an email before calling Get Customer, Update Customer or Create Subscription. Returns one page of up to Limit customers (1-100, default 25) under items, plus next_offset; pass next_offset back as Offset to read the next page, and stop when it is null. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: listCustomersSchema,
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Exact email address to match.',
      required: false,
    }),
    first_name: Property.ShortText({
      displayName: 'First Name',
      required: false,
    }),
    last_name: Property.ShortText({
      displayName: 'Last Name',
      required: false,
    }),
    company: Property.ShortText({
      displayName: 'Company',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Number of customers per page (1-100). Defaults to 25.',
      required: false,
      defaultValue: 25,
    }),
    offset: Property.ShortText({
      displayName: 'Offset',
      description: 'The Next Offset value from a previous page.',
      required: false,
    }),
  },
  async run(context) {
    const { email, first_name, last_name, company, limit, offset } =
      context.propsValue;
    const operation = 'list customers';
    const response = await chargebeeRequest<unknown>({
      site: context.auth.props.site,
      apiKey: context.auth.props.api_key,
      method: HttpMethod.GET,
      path: '/customers',
      operation,
      query: {
        limit: resolveLimit(limit),
        offset: optionalTrimmed(offset),
        'email[is]': optionalTrimmed(email),
        'first_name[is]': optionalTrimmed(first_name),
        'last_name[is]': optionalTrimmed(last_name),
        'company[is]': optionalTrimmed(company),
      },
    });
    return parseListResponse({
      body: response,
      operation,
      mapEntry: (entry) => pickRecord({ entry, key: 'customer' }),
    });
  },
});
