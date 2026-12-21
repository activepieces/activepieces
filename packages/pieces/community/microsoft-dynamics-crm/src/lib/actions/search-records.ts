import { Property, createAction } from '@activepieces/pieces-framework';
import { dynamicsCRMAuth } from '../auth';
import { DynamicsCRMCommon, makeClient } from '../common';
import { MAX_PAGE_SIZE } from '../common/constants';
import { odata } from '../common/odata';
import { searchRecordsOutputSchema } from '../common/output-schemas';
import { dynamicsProps } from '../common/props';

export const searchRecordsAction = createAction({
  auth: dynamicsCRMAuth,
  name: 'search_records',
  classification: 'SEARCH',
  displayName: 'Search Records',
  description: 'Lists records of a table with an optional filter and sort.',
  audience: 'human',
  aiMetadata: {
    description: 'Lists Dynamics 365 records with an OData filter. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    entityType: DynamicsCRMCommon.entityType('The table to search.'),
    filter: Property.ShortText({
      displayName: 'Filter',
      description: 'An OData filter. Lookups use names like _ownerid_value.',
      required: false,
      placeholder: 'statecode eq 0',
    }),
    columns: dynamicsProps.columnsDropdown({ entitySetProp: 'entityType' }),
    orderBy: Property.ShortText({
      displayName: 'Sort By',
      description: 'A column name, then asc or desc.',
      required: false,
      placeholder: 'createdon desc',
    }),
    limit: Property.Number({
      displayName: 'Page Size',
      description: 'Records per page. Use Next Page Link for more.',
      required: false,
      defaultValue: 50,
      display: 'stepper',
      min: 1,
      max: MAX_PAGE_SIZE,
      step: 1,
    }),
    nextLink: Property.ShortText({
      displayName: 'Next Page Link',
      description: 'From an earlier search. Filter, Columns and Sort By are then ignored.',
      required: false,
      advanced: true,
    }),
    includeFormattedValues: Property.Checkbox({
      displayName: 'Include Readable Values',
      description: 'Adds display text fields, such as statuscode_formatted.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    { key: 'find', display: 'section', label: 'Find', icon: 'filter', props: ['entityType', 'filter', 'columns'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['orderBy', 'limit'] },
  ],
  outputSchema: searchRecordsOutputSchema,
  async run(context) {
    const { entityType, filter, columns, orderBy, limit, nextLink, includeFormattedValues } = context.propsValue;
    return await makeClient(context.auth).listRecords({
      entitySet: entityType,
      filter: dynamicsProps.readString(filter),
      select: odata.parseColumnList(columns),
      orderby: dynamicsProps.readString(orderBy),
      pageSize: odata.readPageSize({ value: limit, max: MAX_PAGE_SIZE }),
      nextLink: dynamicsProps.readString(nextLink),
      formatted: includeFormattedValues === true,
    });
  },
});
