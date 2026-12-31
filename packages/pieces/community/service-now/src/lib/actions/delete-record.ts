import {
  createAction,
  Property,
  MarkdownVariant,
} from '@activepieces/pieces-framework';
import {
  tableDropdown,
  recordDropdown,
  createServiceNowClient,
  servicenowAuth,
  resolveSysId,
  recordSysIdProp,
} from '../common/props';

export const deleteRecordAction = createAction({
  auth: servicenowAuth,
  name: 'delete_record',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Record',
  description: 'Delete a record from a specified table',
  audience: 'both',
  aiMetadata: {
    description:
      'Permanently deletes a record from any ServiceNow table, identified by its sys_id (chosen from the record dropdown or passed manually). Use to remove a specific known record; this is destructive and cannot be undone. Requires the table and the record sys_id.',
    idempotent: false,
  },
  props: {
    delete_warning: Property.MarkDown({
      value: 'This deletes the record in ServiceNow, also when you test the step.',
      variant: MarkdownVariant.WARNING,
    }),
    table: tableDropdown,
    record: recordDropdown,
    manual_sys_id: recordSysIdProp,
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Record to Delete',
      icon: 'trash',
      props: ['delete_warning', 'table', 'record', 'manual_sys_id'],
    },
  ],
  async run(context) {
    const { table, record, manual_sys_id } = context.propsValue;
    const sysId = resolveSysId({ selected: record, manual: manual_sys_id });

    const client = createServiceNowClient(context.auth);
    await client.deleteRecord(table, sysId);

    return {
      success: true,
      table,
      sys_id: sysId,
    };
  },
});
