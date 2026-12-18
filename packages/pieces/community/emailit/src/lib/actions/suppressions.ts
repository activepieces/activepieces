import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';
import { emailitValues } from '../common/values';

export const listSuppressionsAction = createAction({
  auth: emailitAuth,
  name: 'list_suppressions',
  displayName: 'List Suppressions',
  description: 'List suppressed email addresses in your Emailit workspace.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of suppressed email addresses (recipient blocks, bounces, complaints, unsubscribes) in your Emailit workspace via GET /v2/suppressions. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.suppressionList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'limit', 'page'] },
  ],
  props: {
    search: Property.ShortText({
      displayName: 'Search',
      description: 'Filter suppressions by email address or reason.',
      required: false,
    }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/suppressions',
      query: {
        search: emailitValues.optionalText(propsValue.search),
        limit,
        page,
      },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});
