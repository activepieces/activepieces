import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { automatumAuth } from '../auth';
import { automatumRequest, limitProp, listAll, PATHS } from '../common';

export const createCustomer = createAction({
  auth: automatumAuth,
  name: 'create_customer',
  classification: 'WRITE',
  displayName: 'Create Customer',
  description: 'Creates a customer in Automatum.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new customer record in Automatum with a company and one contact. Use Find Customer first to avoid duplicates; each call creates a new customer.',
    idempotent: false,
  },
  props: {
    companyName: Property.ShortText({ displayName: 'Company Name', required: true }),
    contactName: Property.ShortText({ displayName: 'Contact Name', required: true }),
    contactEmail: Property.ShortText({ displayName: 'Contact Email', required: true }),
    contactPhone: Property.ShortText({ displayName: 'Contact Phone', required: true }),
    website: Property.ShortText({ displayName: 'Company Website', required: false }),
    countryCode: Property.ShortText({
      displayName: 'Country Code',
      description: 'Two-letter code, for example US or AU.',
      required: false,
    }),
    cloudIdentifier: Property.ShortText({
      displayName: 'Cloud Identifier',
      description: 'The buyer ID from the cloud marketplace, if you have it.',
      required: false,
    }),
  },
  async run({ auth, propsValue: p }) {
    return automatumRequest(auth.props, HttpMethod.POST, PATHS.customers, {
      ...(p.cloudIdentifier ? { cloudIdentifier: p.cloudIdentifier } : {}),
      details: {
        company: { name: p.companyName, website: p.website, countryCode: p.countryCode },
        contacts: [{ name: p.contactName, email: p.contactEmail, phone: p.contactPhone }],
      },
    });
  },
});

export const getCustomer = createAction({
  auth: automatumAuth,
  name: 'get_customer',
  classification: 'READ',
  displayName: 'Get Customer',
  description: 'Gets a customer by ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get one Automatum customer by its ID. Use Find Customer when you only know an email, company name or cloud identifier.',
    idempotent: true,
  },
  props: {
    customerId: Property.ShortText({ displayName: 'Customer ID', required: true }),
  },
  async run({ auth, propsValue }) {
    return automatumRequest(
      auth.props,
      HttpMethod.GET,
      `${PATHS.customers}/${encodeURIComponent(propsValue.customerId)}`,
    );
  },
});

export const listCustomers = createAction({
  auth: automatumAuth,
  name: 'list_customers',
  classification: 'SEARCH',
  displayName: 'List Customers',
  description: 'Lists customers.',
  audience: 'both',
  aiMetadata: {
    description:
      'List Automatum customers, up to an optional limit. Use Find Customer to look one up by email or name.',
    idempotent: true,
  },
  props: { limit: limitProp },
  async run({ auth, propsValue }) {
    return listAll(auth.props, PATHS.customers, propsValue.limit ?? undefined);
  },
});

export const findCustomer = createAction({
  auth: automatumAuth,
  name: 'find_customer',
  classification: 'SEARCH',
  displayName: 'Find Customer',
  description: 'Finds customers by contact email, company name or cloud identifier.',
  audience: 'both',
  aiMetadata: {
    description:
      'Find Automatum customers whose contact email, company name or cloud (buyer) identifier exactly matches the term, ignoring case. Returns zero or more customers.',
    idempotent: true,
  },
  props: {
    term: Property.ShortText({
      displayName: 'Search Term',
      description: 'Exact contact email, company name or cloud identifier (not case-sensitive).',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const term = propsValue.term.toLowerCase();
    // The API has no search filter, so this filters the full list.
    const customers = await listAll(auth.props, PATHS.customers);
    return customers.filter((c) => {
      const details = (c['details'] ?? {}) as {
        company?: { name?: string };
        contacts?: { email?: string }[];
      };
      return [c['cloudIdentifier'], details.company?.name, ...(details.contacts ?? []).map((x) => x.email)].some(
        (v) => typeof v === 'string' && v.toLowerCase() === term,
      );
    });
  },
});
