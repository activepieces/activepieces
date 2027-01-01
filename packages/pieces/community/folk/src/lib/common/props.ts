import { Property } from '@activepieces/pieces-framework';
import { folkAuth } from './auth';
import { FolkApiError, folkClient, FolkAuthValue } from './client';

export const folkProps = {
  group_id: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: folkAuth,
      displayName: 'Group',
      description,
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return { disabled: true, placeholder: 'Connect Folk to see groups.', options: [] };
        }
        try {
          const { items, truncated } = await folkClient.listForDropdown<FolkGroup>({ auth, path: '/v1/groups' });
          return {
            disabled: false,
            placeholder:
              items.length === 0
                ? 'No groups found. Create one in Folk first.'
                : placeholderFor({ count: items.length, truncated, noun: 'groups', verb: 'Select a group' }),
            options: items.map((group) => ({ label: group.name, value: group.id })),
          };
        } catch (error) {
          return { disabled: true, placeholder: loadErrorPlaceholder({ error, noun: 'groups' }), options: [] };
        }
      },
    }),

  company_id: (required = false) =>
    Property.Dropdown({
      auth: folkAuth,
      displayName: 'Company',
      description: 'Type to search by name.',
      required,
      refreshers: [],
      refreshOnSearch: true,
      options: async ({ auth }, { searchValue }) => {
        if (!auth) {
          return { disabled: true, placeholder: 'Connect Folk to see companies.', options: [] };
        }
        try {
          const page = await searchCompanies({ auth, searchValue });
          return {
            disabled: false,
            placeholder: page.items.length === 0 ? 'No companies found' : 'Select a company (type to search)',
            options: page.items.map((company) => ({ label: companyLabel({ company }), value: company.id })),
          };
        } catch (error) {
          return { disabled: true, placeholder: loadErrorPlaceholder({ error, noun: 'companies' }), options: [] };
        }
      },
    }),

  companyIds: ({ description }: { description: string }) =>
    Property.MultiSelectDropdown({
      auth: folkAuth,
      displayName: 'Companies',
      description,
      required: false,
      refreshers: [],
      refreshOnSearch: true,
      options: async ({ auth }, { searchValue }) => {
        if (!auth) {
          return { disabled: true, placeholder: 'Connect Folk to see companies.', options: [] };
        }
        try {
          const page = await searchCompanies({ auth, searchValue });
          return {
            disabled: false,
            placeholder: page.items.length === 0 ? 'No companies found' : 'Select companies (type to search)',
            options: page.items.map((company) => ({ label: companyLabel({ company }), value: company.id })),
          };
        } catch (error) {
          return { disabled: true, placeholder: loadErrorPlaceholder({ error, noun: 'companies' }), options: [] };
        }
      },
    }),

  person_id: (required = false) =>
    Property.Dropdown({
      auth: folkAuth,
      displayName: 'Person',
      description: 'Type to search by name.',
      required,
      refreshers: [],
      refreshOnSearch: true,
      options: async ({ auth }, { searchValue }) => {
        if (!auth) {
          return { disabled: true, placeholder: 'Connect Folk to see people.', options: [] };
        }
        try {
          const query: Record<string, string> = {};
          const term = searchValue?.trim();
          if (term) {
            query['filter[fullName][like]'] = term;
          }
          const page = await folkClient.listPage<FolkPersonSummary>({ auth, path: '/v1/people', query, limit: 100 });
          return {
            disabled: false,
            placeholder: page.items.length === 0 ? 'No people found' : 'Select a person (type to search)',
            options: page.items.map((person) => ({ label: personLabel({ person }), value: person.id })),
          };
        } catch (error) {
          return { disabled: true, placeholder: loadErrorPlaceholder({ error, noun: 'people' }), options: [] };
        }
      },
    }),

  emails: () =>
    Property.Array({
      displayName: 'Emails',
      description: 'The first one is the primary email.',
      required: false,
      properties: {
        value: Property.ShortText({
          displayName: 'Email',
          required: true,
          placeholder: 'ada@example.com',
        }),
      },
    }),

  phones: () =>
    Property.Array({
      displayName: 'Phone Numbers',
      description: 'The first one is the primary phone number.',
      required: false,
      properties: {
        value: Property.ShortText({
          displayName: 'Phone Number',
          required: true,
          placeholder: '+1 555 010 1234',
        }),
      },
    }),

  urls: () =>
    Property.Array({
      displayName: 'URLs',
      description: 'The first one is the primary URL.',
      required: false,
      properties: {
        value: Property.ShortText({
          displayName: 'URL',
          required: true,
          placeholder: 'https://example.com',
        }),
      },
    }),

  addresses: () =>
    Property.Array({
      displayName: 'Addresses',
      description: 'The first one is the primary address.',
      required: false,
      properties: {
        value: Property.ShortText({
          displayName: 'Address',
          required: true,
          placeholder: '10 Main St, Paris',
        }),
      },
    }),
};

function searchCompanies({ auth, searchValue }: { auth: FolkAuthValue; searchValue?: string }) {
  const query: Record<string, string> = {};
  const term = searchValue?.trim();
  if (term) {
    query['filter[name][like]'] = term;
  }
  return folkClient.listPage<FolkCompanySummary>({ auth, path: '/v1/companies', query, limit: 100 });
}

function placeholderFor({ count, truncated, noun, verb }: { count: number; truncated: boolean; noun: string; verb: string }): string {
  if (count === 0) {
    return `No ${noun} found`;
  }
  return truncated ? `${verb} (showing the first ${count} ${noun})` : verb;
}

function loadErrorPlaceholder({ error, noun }: { error: unknown; noun: string }): string {
  if (!(error instanceof FolkApiError)) {
    return `Could not load ${noun}. Try again in a moment.`;
  }
  if (error.status === 401 || error.status === 403) {
    return `Could not load ${noun}. Check the API key in the connection.`;
  }
  if (error.status === 429) {
    return `Could not load ${noun}. Folk is limiting requests, so wait a moment and try again.`;
  }
  return `Could not load ${noun}. ${error.message}`;
}

function companyLabel({ company }: { company: FolkCompanySummary }): string {
  const emails = (company.emails ?? []).filter((email) => typeof email === 'string' && email.length > 0).join(', ');
  const name = company.name || `Company ${company.id}`;
  return emails ? `${name} (${emails})` : name;
}

function personLabel({ person }: { person: FolkPersonSummary }): string {
  const name = person.fullName || `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim();
  const emails = (person.emails ?? []).filter((email) => typeof email === 'string' && email.length > 0).join(', ');
  if (!name) {
    return emails || `Person ${person.id}`;
  }
  return emails ? `${name} (${emails})` : name;
}

type FolkGroup = { id: string; name: string };
type FolkCompanySummary = { id: string; name?: string; emails?: unknown[] };
type FolkPersonSummary = { id: string; fullName?: string; firstName?: string; lastName?: string; emails?: unknown[] };
