import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { Property, createAction } from '@activepieces/pieces-framework';
import type { docs_v1 } from '../../../common/types';
import { insertTableRowActionOutputSchema } from '../../../output-schemas';

export const insertTableRowAction = createAction({
  auth: googleDocsAuth,
  name: 'insert_table_row',
  classification: 'WRITE',
  displayName: 'Insert Table Row',
  description: 'Insert a row into an existing table in a Google Docs document',
  audience: 'ai',
  aiMetadata: {
    description:
      'Inserts a new row into an existing table in a Google Docs document. The row is inserted above or below the cell identified by rowIndex and columnIndex. Use "insertBelow" to control the insertion side. Not idempotent: each call inserts another row.',
    idempotent: false,
  },
  outputSchema: insertTableRowActionOutputSchema,
  props: {
    documentId: Property.ShortText({
      displayName: 'Document ID',
      description: 'The ID of the document containing the table.',
      required: true,
    }),
    tableStartIndex: Property.Number({
      displayName: 'Table Start Index',
      description: 'Obtain the table start index from Read Document — cannot be guessed.',
      required: true,
    }),
    rowIndex: Property.Number({
      displayName: 'Row Index',
      description: 'Zero-based row index of the reference cell used to identify the row.',
      required: true,
    }),
    columnIndex: Property.Number({
      displayName: 'Column Index',
      description: 'Zero-based column index of the reference cell.',
      required: true,
    }),
    insertBelow: Property.Checkbox({
      displayName: 'Insert Below',
      description: 'If true, the new row is inserted below the reference cell; if false, above.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const { documentId, tableStartIndex, rowIndex, columnIndex, insertBelow } = context.propsValue;
    const { docs } = await googleDocsClient.create({ auth: context.auth });

    const request: docs_v1.Schema$Request = {
      insertTableRow: {
        tableCellLocation: {
          tableStartLocation: { index: tableStartIndex },
          rowIndex,
          columnIndex,
        },
        insertBelow: insertBelow ?? false,
      },
    };

    try {
      await docs.documents.batchUpdate({
        documentId,
        requestBody: { requests: [request] },
      });
      return {
        success: true,
        documentId,
        tableStartIndex,
        rowIndex,
        columnIndex,
        insertBelow: insertBelow ?? false,
      };
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'insert table row into' }));
    }
  },
});
