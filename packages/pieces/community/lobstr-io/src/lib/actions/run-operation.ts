import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { lobstrIoAuth } from '../auth';
import { lobstrIoApi, RunAnswer, RunCall } from '../common';

const MAX_PAGES = 100;

export const runOperation = createAction({
  auth: lobstrIoAuth,
  name: 'run_operation',
  classification: 'READ',
  displayName: 'Run Operation',
  description: 'Gets records from a website: Google Maps places and reviews, Airbnb homes, posts on X, and more.',
  audience: 'human',
  aiMetadata: {
    description:
      'Run one lobstr.io operation picked from its catalog, with its options as form fields, and get its records as JSON, page after page up to Max Records. Each page costs the operation\'s credits, so a retry is billed again.',
    idempotent: false,
  },
  props: {
    operation: Property.Dropdown({
      auth: lobstrIoAuth,
      displayName: 'Operation',
      description: 'What to get. Type a site or what you need, such as "google maps reviews". Each operation shows its price.',
      required: true,
      refreshers: [],
      refreshOnSearch: true,
      options: async (_propsValue, { searchValue }) => {
        const operations = await lobstrIoApi.getCatalog();
        return {
          disabled: false,
          options: lobstrIoApi
            .rankOperations({ operations, query: searchValue ?? '' })
            .map((operation) => ({ label: lobstrIoApi.operationLabel({ operation }), value: operation.id })),
        };
      },
    }),
    options: Property.DynamicProperties({
      auth: lobstrIoAuth,
      displayName: 'Options',
      description: 'The options of the operation. The required ones come first.',
      required: true,
      refreshers: ['operation'],
      props: async ({ operation }) => {
        if (typeof operation !== 'string' || !operation) {
          return {};
        }
        const contract = await lobstrIoApi.getContract({ operationId: operation });
        return lobstrIoApi.optionProps({ input: contract.input });
      },
    }),
    fields: Property.MultiSelectDropdown({
      auth: lobstrIoAuth,
      displayName: 'Fields',
      description: 'Keep only these fields of each record, for smaller results. Leave empty to get every field.',
      required: false,
      refreshers: ['operation'],
      options: async ({ operation }) => {
        if (typeof operation !== 'string' || !operation) {
          return { disabled: true, options: [], placeholder: 'Select an operation first' };
        }
        const contract = await lobstrIoApi.getContract({ operationId: operation });
        return {
          disabled: false,
          options: lobstrIoApi.recordPaths({ record: contract.record }).map(({ path }) => ({ label: path, value: path })),
        };
      },
    }),
    maxRecords: Property.Number({
      displayName: 'Max Records',
      description:
        'How many records to get. The action reads page after page until it has them, up to 100 pages; each page costs the operation\'s credits. Leave empty to get the first page only.',
      required: false,
    }),
  },
  async run(context) {
    const { operation, options, fields, maxRecords } = context.propsValue;
    const target = lobstrIoApi.splitOperationId({ operationId: operation });
    if (!target) {
      throw new Error(`"${operation}" is not an operation of lobstr.io. Pick one from the list.`);
    }
    const first: RunCall = {
      ...target,
      options: lobstrIoApi.optionValues({ values: options ?? {} }),
      ...(lobstrIoApi.fieldList({ fields }) ? { fields: lobstrIoApi.fieldList({ fields }) } : {}),
    };
    const pages = await readPages({
      apiKey: context.auth.secret_text,
      call: first,
      maxRecords: maxRecords ?? undefined,
      pagesSoFar: [],
    });
    const results = pages.flatMap((page) => page.results ?? []).slice(0, maxRecords ?? undefined);
    const last = pages[pages.length - 1];
    return {
      results,
      count: results.length,
      pages: pages.length,
      cost_credits: pages.reduce((total, page) => total + (page.cost?.credits ?? 0), 0),
      balance_credits: last?.balance?.credits ?? null,
      has_more: last?.has_more ?? false,
      next: lobstrIoApi.nextCall({ next: last?.next }),
      ...(last?.next_error ? { next_error: last.next_error } : {}),
    };
  },
});

async function readPages({ apiKey, call, maxRecords, pagesSoFar }: ReadPagesParams): Promise<RunAnswer[]> {
  const page = await lobstrIoApi.call<RunAnswer>({ apiKey, method: HttpMethod.POST, path: '/v2/run', body: call });
  const pages = [...pagesSoFar, page];
  const records = pages.reduce((total, answer) => total + (answer.results?.length ?? 0), 0);
  const wantsMore = maxRecords !== undefined && records < maxRecords;
  if (!page.next || !wantsMore || pages.length >= MAX_PAGES) {
    return pages;
  }
  return readPages({ apiKey, call: page.next, maxRecords, pagesSoFar: pages });
}

type ReadPagesParams = {
  apiKey: string;
  call: RunCall;
  maxRecords?: number;
  pagesSoFar: RunAnswer[];
};
