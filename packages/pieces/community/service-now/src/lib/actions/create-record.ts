import { createAction, Property } from '@activepieces/pieces-framework';
import { z } from 'zod';
import { ServiceNowRecordSchema } from '../common/types';
import {
  tableDropdown,
  createServiceNowClient,
  servicenowAuth,
  displayValueProp,
  fieldsToReturnProp,
  uiViewProp,
  inputDisplayValueProp,
} from '../common/props';

const CreateRecordInputSchema = z.object({
  table: z.string().min(1),
  fields: z.record(z.string(), z.any()),
  sysparm_display_value: z.enum(['true', 'false', 'all']).optional(),
  sysparm_fields: z.array(z.string()).optional(),
  sysparm_input_display_value: z.boolean().optional(),
  sysparm_view: z.enum(['desktop', 'mobile', 'both']).optional(),
});

export const createRecordAction = createAction({
  auth: servicenowAuth,
  name: 'create_record',
  classification: 'WRITE',
  displayName: 'Create Record',
  description: 'Create a new record in a specified table',
  audience: 'both',
  aiMetadata: {
    description:
      'Inserts a new row into any ServiceNow table (incident, sc_request, problem, change_request, custom tables, etc.) with the field values you supply. Use when you need to open a new record from an automation; for incidents specifically prefer this only when no more specialized action fits. Not idempotent — each call creates a distinct record, so guard against re-running. Requires the target table name and a field map matching that table\'s columns.',
    idempotent: false,
  },
  props: {
    table: tableDropdown,
    fields: Property.Object({
      displayName: 'Record Fields',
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
      key: 'record',
      display: 'section',
      label: 'New Record',
      icon: 'file',
      props: ['table', 'fields'],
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
      fields, 
      sysparm_display_value,
      sysparm_fields,
      sysparm_input_display_value,
      sysparm_view
    } = context.propsValue;

    const input = CreateRecordInputSchema.parse({ 
      table, 
      fields,
      sysparm_display_value,
      sysparm_fields,
      sysparm_input_display_value,
      sysparm_view
    });
    
    const client = createServiceNowClient(context.auth);

    const options = {
      sysparm_display_value: input.sysparm_display_value,
      sysparm_fields: input.sysparm_fields,
      sysparm_input_display_value: input.sysparm_input_display_value,
      sysparm_view: input.sysparm_view,
    };

    const result = await client.createRecord(input.table, input.fields, options);
    return ServiceNowRecordSchema.parse(result);
  },
});