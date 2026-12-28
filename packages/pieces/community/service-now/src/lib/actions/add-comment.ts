import { createAction, Property } from '@activepieces/pieces-framework';
import { ServiceNowRecordSchema } from '../common/types';
import {
  tableDropdown,
  recordDropdown,
  createServiceNowClient,
  servicenowAuth,
  resolveSysId,
  recordSysIdProp,
} from '../common/props';
import { JOURNAL_ELEMENT } from '../common/journal';

export const addCommentAction = createAction({
  auth: servicenowAuth,
  name: 'add_comment',
  classification: 'WRITE',
  displayName: 'Add Comment or Work Note',
  description:
    'Append a customer-visible comment or an internal work note to a record (incident, request, problem, change, etc.)',
  audience: 'both',
  aiMetadata: {
    description:
      'Appends a journal entry to an existing record on any table, choosing between a customer-visible comment and an internal work note via the Type option. Use to post an update or note on a known record (incident, request, problem, change). Not idempotent — each call adds another entry, so re-running duplicates the note. Requires the table, the record sys_id, the entry type, and the text.',
    idempotent: false,
  },
  props: {
    table: tableDropdown,
    record: recordDropdown,
    manual_sys_id: recordSysIdProp,
    comment_type: Property.StaticDropdown({
      displayName: 'Entry Type',
      required: true,
      defaultValue: JOURNAL_ELEMENT.COMMENTS,
      display: 'cards',
      options: {
        disabled: false,
        options: [
          {
            label: 'Comment',
            value: JOURNAL_ELEMENT.COMMENTS,
            description: 'Customer sees',
            icon: 'users',
          },
          {
            label: 'Work Note',
            value: JOURNAL_ELEMENT.WORK_NOTES,
            description: 'Internal only',
            icon: 'text',
          },
        ],
      },
    }),
    comment: Property.LongText({
      displayName: 'Text',
      description: "Added to the record's activity log.",
      required: true,
    }),
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Record',
      icon: 'file',
      props: ['table', 'record', 'manual_sys_id'],
    },
    {
      key: 'entry',
      display: 'section',
      label: 'Entry',
      icon: 'text',
      props: ['comment_type', 'comment'],
    },
  ],
  async run(context) {
    const { table, record, manual_sys_id, comment_type, comment } =
      context.propsValue;
    const sysId = resolveSysId({ selected: record, manual: manual_sys_id });

    const client = createServiceNowClient(context.auth);
    const result = await client.updateRecord(table, sysId, {
      [comment_type]: comment,
    });

    return ServiceNowRecordSchema.parse(result);
  },
});
