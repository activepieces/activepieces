import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi } from '../common/client';
import { flattenRecord } from '../common/output';

export const createDomainSearchAction = createAction({
  auth: billionverifyAuth,
  name: 'create_domain_search',
  classification: 'WRITE',
  displayName: 'Create Domain Search',
  description:
    "Start a search for the email addresses published on a company's website.",
  audience: 'both',
  aiMetadata: {
    description:
      "Starts an asynchronous search for the email addresses published on a company's website and returns its search_id; each returned email is verified. Get the emails with Get Domain Search or the Domain Search Completed trigger. Costs 5 credits per returned email (capped by Max Emails), nothing when none are returned; each call starts a new search, so do not retry blindly.",
    idempotent: false,
  },
  props: {
    domain: Property.ShortText({
      displayName: 'Domain',
      description:
        'The company domain to search, without https:// or a path, e.g. example.com.',
      required: true,
    }),
    maxEmails: Property.Number({
      displayName: 'Max Emails',
      description:
        'The most emails to return, from 1 to 200. Each returned email costs 5 credits, so this caps the cost.',
      required: true,
      defaultValue: 20,
    }),
    includeRoleBased: Property.Checkbox({
      displayName: 'Include Role-based Emails',
      description:
        'Return addresses such as info@ or sales@. Turn off to drop them before they are returned or billed.',
      required: false,
      defaultValue: true,
    }),
    maxPages: Property.Number({
      displayName: 'Max Pages',
      description:
        "Read up to this many pages from the site's sitemap instead of the default crawl, e.g. 100. Does not change the price, but each page adds about 3 seconds.",
      required: false,
    }),
  },
  async run(context) {
    const { maxEmails, includeRoleBased, maxPages } = context.propsValue;
    const domain = context.propsValue.domain
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '');
    if (!Number.isInteger(maxEmails) || maxEmails < 1 || maxEmails > 200) {
      throw new Error('Max Emails must be a whole number from 1 to 200.');
    }
    const search = await billionverifyApi.send<Record<string, unknown>>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/domain/search',
      body: {
        domain,
        max_emails: maxEmails,
        include_role_based: includeRoleBased ?? undefined,
        max_pages: maxPages ?? undefined,
      },
    });
    return flattenRecord(search);
  },
});
