import { MarkdownVariant, Property, createAction, isNil } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';

import { retableAuth } from '../..';
import { retableCommon } from '../common';

export const retableCreateRecordAction = createAction({
  auth: retableAuth,
  name: 'retable_create_record',
  classification: 'WRITE',
  displayName: 'Create Record',
  description: 'Adds a new record (row) to a table.',
  audience: 'both',
  aiMetadata: { description: 'Appends a new row to a Retable table, mapping the supplied column values into a single record. Use to write data into a specific retable; requires the workspace, project, and retable identifiers plus the field values (empty cell values are skipped). Not idempotent — each call inserts another record.', idempotent: false },
  props: {
    workspace_id: retableCommon.workspace_id(),
    project_id: retableCommon.project_id(),
    retable_id: retableCommon.retable_id(),
    instructions: Property.MarkDown({
      value: 'Fields for each column appear after you pick a table.',
      variant: MarkdownVariant.INFO,
    }),
    fields: retableCommon.fields,
  },
  propertyGroups: [
    {
      key: 'destination',
      display: 'section',
      label: 'Location',
      icon: 'location',
      props: ['workspace_id', 'project_id', 'retable_id'],
    },
    {
      key: 'values',
      display: 'section',
      label: 'New Record',
      icon: 'text',
      props: ['instructions', 'fields'],
    },
  ],
  async run(context) {
    const { retable_id } = context.propsValue;
    const fields = context.propsValue.fields;
    const outputData = Object.entries(fields).flatMap(([column_id, cell_value]) =>
      isNil(cell_value) || cell_value === '' ? [] : [{ column_id, cell_value }],
    );

    return (
      await httpClient.sendRequest({
        method: HttpMethod.POST,
        url: `${retableCommon.baseUrl}/retable/${retable_id}/data`,
        headers: {
          ApiKey: context.auth.secret_text,
        },
        body: {
          data: [{ columns: outputData }],
        },
      })
    ).body;
  },
});
