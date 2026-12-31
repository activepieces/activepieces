import { createAction } from '@activepieces/pieces-framework';
import { twentyAuth } from '../auth';
import { twentyApi } from '../common/api';
import { recordParamsUtils } from '../common/record-params';
import { twentyRecordProps } from '../common/record-props';
import { twentyMetadataUtils } from '../common/metadata';

export const findRecords = createAction({
  auth: twentyAuth,
  name: 'findRecords',
  displayName: 'Find Records',
  description: 'Finds records of any object in Twenty CRM.',
  aiMetadata: {
    description:
      'Finds records of the selected object in Twenty CRM that match every given filter (or any of them when match is set to any), or all records when no filter field is chosen. The conditions isEmpty and isNotEmpty need no value; for any other condition an empty value makes the step fail. Emails, links and phones also match their additional values. Use to resolve a record to its ID before updating it, or to check whether it exists. Set sortBy and sortDirection to order the results, e.g. the newest first. Linked records come back as IDs only; set includeLinked to true to also get the linked records themselves, one level deep and at most 60 per list. Set showSystem to true to choose system objects and fields, such as workspace members. Returns at most limit records (default 60), or every match when the limit is turned off. Idempotent: a read-only query with no side effects.',
    idempotent: true,
  },
  classification: 'SEARCH',
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Object',
      icon: 'tag',
      props: ['object'],
    },
    {
      key: 'filters',
      display: 'section',
      label: 'Filter Fields',
      icon: 'filter',
      props: ['fields', 'match', 'filters'],
    },
  ],
  props: {
    object: twentyRecordProps.object({
      required: true,
      description:
        'The type of record to search, e.g. People, Companies or one of your custom objects.',
    }),
    fields: twentyRecordProps.fields({
      required: false,
      displayName: 'Filter By',
      description:
        'The fields to filter on. Every chosen field must be filled in. Choose none to get all records.',
    }),
    match: twentyRecordProps.match({ required: false }),
    filters: twentyRecordProps.filters({
      required: true,
      description: 'Set how each field is compared.',
    }),
    sortBy: twentyRecordProps.sortBy({ required: false }),
    sortDirection: twentyRecordProps.sortDirection({ required: false }),
    includeLinked: twentyRecordProps.includeLinked({ required: false }),
    showSystem: twentyRecordProps.showSystem({ required: false }),
    limitEnabled: twentyRecordProps.limitEnabled({
      description:
        'Stop after a set number of records. Turn off to return every matching record.',
    }),
    limit: twentyRecordProps.limit({
      description:
        'The most records to return.',
    }),
  },
  async run(context) {
    const {
      object,
      fields,
      match,
      filters,
      sortBy,
      sortDirection,
      includeLinked,
      limitEnabled,
      limit,
    } = context.propsValue;
    if (!twentyMetadataUtils.isObjectRef(object))
      throw new Error('Select an object.');

    return await twentyApi.findRecords({
      auth: context.auth,
      objectNamePlural: object.namePlural,
      conditions: recordParamsUtils.parseRequiredConditions({
        fieldKeys: twentyMetadataUtils.fieldKeys({ refs: fields }),
        input: filters ?? {},
        match,
      }),
      orderBy: recordParamsUtils.parseOrderBy({
        fieldKey: sortBy?.key,
        direction: sortDirection,
      }),
      depth: includeLinked ? 1 : undefined,
      limit: recordParamsUtils.parseLimit({
        enabled: limitEnabled,
        input: limit?.['limit'],
      }),
    });
  },
});
