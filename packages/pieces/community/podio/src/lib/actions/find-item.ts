import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { podioApi } from '../common/api';
import { podioClient } from '../common/client';
import { podioProps } from '../common/props';
import { podioUtils } from '../common/utils';
import { podioAuth } from '../auth';
import type { PodioItemFilter } from '../common/types';
import { findItemOutputSchema } from '../output-schemas';

export const findItemAction = createAction({
  auth: podioAuth,
  name: 'find_item',
  outputSchema: findItemOutputSchema,
  classification: 'SEARCH',
  displayName: 'Find Item',
  description: 'Get one item by ID, or list the items in an app that match your filters.',
  audience: 'human',
  aiMetadata: { description: 'Looks up Podio items in one of two modes: fetch a single item directly by its item id, or filter items within an app by field criteria (with limit, offset, and sorting). Use to read a known record or search an app for matching records; the filter mode requires an app id. Idempotent — a read that does not modify data.', idempotent: true },
  propertyGroups: [
    { key: 'search', display: 'section', label: 'How to search', icon: 'filter', props: ['searchType'] },
    { key: 'location', display: 'section', label: 'Where to look', icon: 'inbox', props: ['orgId', 'spaceId', 'appId'] },
    { key: 'single', display: 'section', label: 'Get one item', icon: 'file', props: ['selectedItem', 'itemId', 'markAsViewed'] },
    { key: 'filtering', display: 'section', label: 'Filter items', icon: 'filter', props: ['filters', 'sortBy', 'sortDesc', 'limit'] },
  ],
  props: {
    searchType: Property.Dropdown({
      auth: podioAuth,
      displayName: 'Search Method',
      required: true,
      refreshers: [],
      options: async () => {
        return {
          options: [
            { label: 'Get One Item', value: 'by_id' },
            { label: 'Filter Items in App', value: 'filter' },
          ],
        };
      },
    }),

    orgId: podioProps.orgId({ required: false }),
    spaceId: podioProps.spaceId({ required: false }),
    appId: podioProps.appId({ required: false, description: 'Needed to list or filter items.' }),

    selectedItem: podioProps.itemId({ required: false, description: 'Shows up to 50 items. For another one, use Item ID below.' }),
    itemId: Property.Number({
      displayName: 'Item ID',
      description: 'Used only when no item is picked above.',
      required: false,
    }),
    markAsViewed: Property.Checkbox({
      displayName: 'Mark as Viewed',
      description: 'Marks notifications about this item as read.',
      required: false,
      defaultValue: true,
    }),

    filters: Property.Object({
      displayName: 'Search Filters',
      description: 'Field ID or external ID, and the value. Lists go in brackets: [1, 2].',
      required: false,
    }),
    sortBy: Property.ShortText({
      displayName: 'Sort By',
      description: 'A field ID, or created_on, last_edit_on or title.',
      required: false,
      placeholder: 'created_on',
    }),
    sortDesc: Property.Checkbox({
      displayName: 'Sort Descending',
      description: 'Only used with Sort By.',
      required: false,
      defaultValue: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Items to return, from 1 to 500.',
      required: false,
      defaultValue: 20,
    }),

    offset: Property.Number({
      displayName: 'Offset',
      description: 'Items to skip, to read past the first page.',
      required: false,
      defaultValue: 0,
      advanced: true,
    }),
  },
  async run(context) {
    const { 
      searchType, 
      itemId, 
      selectedItem,
      markAsViewed,
      orgId,
      spaceId,
      appId, 
      filters, 
      limit, 
      offset, 
      sortBy, 
      sortDesc 
    } = context.propsValue;

    if (searchType === 'by_id') {
      const finalItemId = selectedItem || itemId;
      
      if (!finalItemId) {
        throw new Error('Item ID is required. Please provide an item ID or select an item from the dropdown.');
      }

      const queryParams: QueryParams = {};
      if (typeof markAsViewed === 'boolean') {
        queryParams['mark_as_viewed'] = markAsViewed.toString();
      }

      return await podioClient.request<unknown>({
        method: HttpMethod.GET,
        auth: context.auth,
        path: `/item/${finalItemId}`,
        query: queryParams,
      });
    } else if (searchType === 'filter') {
      if (!appId) {
        throw new Error('App selection is required for filtering. Please select an app first.');
      }

      if (limit && (limit < 1 || limit > 500)) {
        throw new Error('Limit must be between 1 and 500.');
      }

      if (offset && offset < 0) {
        throw new Error('Offset must be 0 or greater.');
      }

      const body: PodioItemFilter = {};
      
      if (filters && typeof filters === 'object' && Object.keys(filters).length > 0) {
        body.filters = podioUtils.structuredEntries({ values: filters });
      }

      if (limit) {
        body.limit = limit;
      }

      if (offset) {
        body.offset = offset;
      }

      if (sortBy && sortBy.trim()) {
        body.sort_by = sortBy.trim();
        body.sort_desc = Boolean(sortDesc);
      }

      return await podioApi.filterItems({ auth: context.auth, appId, body });
    } else {
      throw new Error('Invalid search method. Please select either "Get One Item" or "Filter Items in App".');
    }
  },
});
