import {
  createAction,
  Property,
  MarkdownVariant,
} from '@activepieces/pieces-framework';
import { z } from 'zod';
import { ServiceNowRecordSchema } from '../common/types';
import {
  tableDropdown,
  recordDropdown,
  createServiceNowClient,
  servicenowAuth,
  recordSysIdProp,
  displayValueProp,
  fieldsToReturnProp,
  uiViewProp,
  inputDisplayValueProp,
} from '../common/props';

const UpdateRecordInputSchema = z.object({
  table: z.string().min(1),
  sys_id: z.string().min(1),
  fields: z.record(z.string(), z.any()),
  sysparm_display_value: z.enum(['true', 'false', 'all']).optional(),
  sysparm_fields: z.array(z.string()).optional(),
  sysparm_input_display_value: z.boolean().optional(),
  sysparm_view: z.enum(['desktop', 'mobile', 'both']).optional(),
});

export const updateRecordAction = createAction({
  auth: servicenowAuth,
  name: 'update_record',
  classification: 'WRITE',
  displayName: 'Update Record',
  description: 'Update an existing record in a specified table',
  audience: 'both',
  aiMetadata: {
    description:
      'Updates field values on an existing record in any ServiceNow table, identified by its sys_id (pick from the record dropdown or pass a raw sys_id manually). Use to change status, reassign, or edit fields on a known record. Idempotent: applying the same field values to the same sys_id repeatedly leaves the record in the same state. Requires the table and the record sys_id plus the fields to set.',
    idempotent: true,
  },
  props: {
    table: tableDropdown,
    record: recordDropdown,
    manual_sys_id: recordSysIdProp,
    update_note: Property.MarkDown({
      value: 'Fields you do not list keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    fields: Property.Object({
      displayName: 'Fields to Update',
      description: 'Column name on the left, its value on the right.',
      required: true,
    }),
    sysparm_display_value: displayValueProp,
    sysparm_fields: fieldsToReturnProp,
    sysparm_input_display_value: inputDisplayValueProp,
    sysparm_view: uiViewProp,
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Record to Update',
      icon: 'file',
      props: ['table', 'record', 'manual_sys_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'type',
      props: ['update_note', 'fields'],
    },
    {
      key: 'response',
      display: 'section',
      label: 'Response',
      icon: 'sliders',
      props: ['sysparm_display_value', 'sysparm_fields'],
    },
  ],
  async run(context) {
    const {
      table,
      record,
      manual_sys_id,
      fields,
      sysparm_display_value,
      sysparm_fields,
      sysparm_input_display_value,
      sysparm_view,
    } = context.propsValue;

    const recordId = record || manual_sys_id;
    if (!recordId) {
      throw new Error(
        'Either record selection or manual sys_id must be provided'
      );
    }

    const input = UpdateRecordInputSchema.parse({
      table,
      sys_id: recordId,
      fields,
      sysparm_display_value,
      sysparm_fields,
      sysparm_input_display_value,
      sysparm_view,
    });

    const client = createServiceNowClient(context.auth);

    const options = {
      sysparm_display_value: input.sysparm_display_value,
      sysparm_fields: input.sysparm_fields,
      sysparm_input_display_value: input.sysparm_input_display_value,
      sysparm_view: input.sysparm_view,
    };

    const result = await client.updateRecord(
      input.table,
      input.sys_id,
      input.fields,
      options
    );
    return ServiceNowRecordSchema.parse(result);
  },
});
