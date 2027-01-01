import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi } from '../common/client';
import { flattenRecord, flattenRows } from '../common/output';

export const getDomainSearchAction = createAction({
  auth: billionverifyAuth,
  name: 'get_domain_search',
  classification: 'READ',
  displayName: 'Get Domain Search',
  description:
    'Get the status of a domain search and, once it has finished, the emails found.',
  audience: 'both',
  aiMetadata: {
    description:
      'Gets the status of a domain search started with Create Domain Search and, once it is completed, the verified emails found on the site with names and titles when known. Read-only; safe to retry.',
    idempotent: true,
  },
  props: {
    searchId: Property.ShortText({
      displayName: 'Search ID',
      description:
        'The search_id returned by Create Domain Search or the Domain Search Completed trigger, e.g. dsr_e99859c4c3d6ea679b9eb44d4b.',
      required: true,
    }),
  },
  async run(context) {
    const searchId = context.propsValue.searchId.trim();
    if (searchId.length === 0) {
      throw new Error('Enter the Search ID of a domain search.');
    }
    const { result, ...search } = await billionverifyApi.send<{
      result?: { emails?: Record<string, unknown>[]; [key: string]: unknown };
      [key: string]: unknown;
    }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: `/v1/domain/search/${encodeURIComponent(searchId)}`,
    });
    const { emails, ...summary } = result ?? {};
    return {
      ...flattenRecord(search),
      ...flattenRecord(summary),
      emails: flattenRows(emails ?? []),
    };
  },
});
