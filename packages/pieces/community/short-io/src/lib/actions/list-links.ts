import { createAction, Property } from '@activepieces/pieces-framework';
import { shortIoAuth } from '../common/auth';
import { shortIoLinkQueries } from '../common/link-queries';
import { shortIoLinks } from '../common/links';
import { shortIoSchemas } from '../common/output-schemas';
import { domainIdDropdown, folderIdDropdown } from '../common/props';
import { shortIoValues } from '../common/values';

export const listLinksAction = createAction({
  auth: shortIoAuth,
  name: 'list-short-links',
  classification: 'SEARCH',
  displayName: 'List Links',
  description: 'Get one page of links on a domain, with optional filters.',
  audience: 'human',
  aiMetadata: {
    description:
      'Lists one page of short links on a domain, with optional folder, link ID, creation-date and sort filters. Pass the returned nextPageToken as Page Token to get the next page. Read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: shortIoSchemas.legacyLinkList,
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Links',
      icon: 'inbox',
      props: ['domain', 'folderId'],
    },
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['idString', 'createdAt', 'afterDate', 'beforeDate'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['limit', 'dateSortOrder', 'pageToken'],
    },
  ],
  props: {
    domain: {
      ...domainIdDropdown,
      required: true,
      description: 'Domain to list links from.',
    },
    folderId: { ...folderIdDropdown, description: 'Only list links in this folder.' },
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Links per page, up to 150. Empty: 50.',
      required: false,
      width: 'half',
      display: 'stepper',
      min: 1,
      max: 150,
      step: 1,
    }),
    idString: Property.ShortText({
      displayName: 'Link ID',
      description: 'Only return the link with this idString.',
      required: false,
    }),
    createdAt: Property.ShortText({
      displayName: 'Exact Creation Time',
      description: 'Only links created at exactly this time (ISO 8601 or timestamp).',
      required: false,
    }),
    beforeDate: Property.DateTime({
      displayName: 'Before Date',
      description: 'Return links created before this date and time.',
      required: false,
      width: 'half',
    }),
    afterDate: Property.DateTime({
      displayName: 'After Date',
      description: 'Return links created after this date and time.',
      required: false,
      width: 'half',
    }),
    dateSortOrder: Property.StaticDropdown({
      displayName: 'Date Sort Order',
      description: 'Order by creation date.',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        options: [
          { label: 'Oldest first', value: 'asc' },
          { label: 'Newest first', value: 'desc' },
        ],
      },
    }),
    pageToken: Property.ShortText({
      displayName: 'Page Token',
      description: 'nextPageToken from the previous run, to get the next page.',
      required: false,
    }),
  },
  async run({ propsValue, auth }) {
    const domain = shortIoLinks.parseDomainProp(propsValue.domain);
    const limit = shortIoValues.optionalNumber({ value: propsValue.limit, label: 'Limit', min: 1, max: 150 });
    const page = await shortIoLinkQueries.listPage({
      auth,
      domainId: domain.id,
      query: {
        limit,
        idString: propsValue.idString?.trim(),
        createdAt: propsValue.createdAt?.trim(),
        beforeDate: propsValue.beforeDate,
        afterDate: propsValue.afterDate,
        dateSortOrder: propsValue.dateSortOrder,
        pageToken: propsValue.pageToken?.trim(),
        folderId: propsValue.folderId,
      },
    });
    return {
      success: true,
      message: `Retrieved ${page.links.length} links on this page${page.nextPageToken ? ' (more pages available)' : ''}`,
      data: { count: page.count, links: page.links, nextPageToken: page.nextPageToken },
    };
  },
});
