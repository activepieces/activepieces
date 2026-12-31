import { createAction } from '@activepieces/pieces-framework';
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
  excludeReferenceLinksProp,
  queryNoDomainProp,
  uiViewProp,
} from '../common/props';

const GetRecordInputSchema = z.object({
  table: z.string().min(1),
  sys_id: z.string().min(1),
  sysparm_display_value: z.enum(['true', 'false', 'all']).optional(),
  sysparm_exclude_reference_link: z.boolean().optional(),
  sysparm_fields: z.array(z.string()).optional(),
  sysparm_query_no_domain: z.boolean().optional(),
  sysparm_view: z.enum(['desktop', 'mobile', 'both']).optional(),
});

export const getRecordAction = createAction({
  auth: servicenowAuth,
  name: 'get_record',
  classification: 'READ',
  displayName: 'Get Record',
  description: 'Retrieve a specific record by its ID',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches a single record from any ServiceNow table by its sys_id (select from the record dropdown or supply a raw sys_id). Use when you already have the record identifier and need its current field values; for searching by criteria instead use Find Records. Read-only and idempotent. Requires the table and the record sys_id.',
    idempotent: true,
  },
  props: {
    table: tableDropdown,
    record: recordDropdown,
    manual_sys_id: recordSysIdProp,
    sysparm_display_value: displayValueProp,
    sysparm_exclude_reference_link: excludeReferenceLinksProp,
    sysparm_fields: fieldsToReturnProp,
    sysparm_query_no_domain: queryNoDomainProp,
    sysparm_view: uiViewProp,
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
      sysparm_display_value,
      sysparm_exclude_reference_link,
      sysparm_fields,
      sysparm_query_no_domain,
      sysparm_view
    } = context.propsValue;

    const recordId = record || manual_sys_id;
    if (!recordId) {
      throw new Error('Either record selection or manual sys_id must be provided');
    }
    
    const input = GetRecordInputSchema.parse({ 
      table, 
      sys_id: recordId, 
      sysparm_display_value,
      sysparm_exclude_reference_link,
      sysparm_fields,
      sysparm_query_no_domain,
      sysparm_view
    });
    
    const client = createServiceNowClient(context.auth);

    const options = {
      sysparm_display_value: input.sysparm_display_value,
      sysparm_exclude_reference_link: input.sysparm_exclude_reference_link,
      sysparm_fields: input.sysparm_fields,
      sysparm_query_no_domain: input.sysparm_query_no_domain,
      sysparm_view: input.sysparm_view,
    };

    const result = await client.getRecord(input.table, input.sys_id, options);
    return ServiceNowRecordSchema.parse(result);
  },
});