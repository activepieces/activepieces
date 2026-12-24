import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { Property, createAction } from '@activepieces/pieces-framework';
import type { docs_v1 } from '../../../common/types';
import { deleteTableColumnActionOutputSchema } from '../../../output-schemas';

export const deleteTableColumnAction = createAction({
  auth: googleDocsAuth,
  name: 'delete_table_column',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Table Column',
  description: 'Delete a column from a table in a Google Docs document',
  audience: 'ai',
  aiMetadata: {
    description:
      'Permanently deletes a column from a table in a Google Docs document. The column to delete is addressed by the table\'s start index plus the row and column coordinates of any cell in that column. All three index values (tableStartIndex, rowIndex, columnIndex) must be obtained from Read Document (gdocs_get_document) — they cannot be guessed. Destructive and not idempotent: all content in the column is permanently removed.',
    idempotent: false,
  },
  outputSchema: deleteTableColumnActionOutputSchema,
  props: {
    documentId: Property.ShortText({
      displayName: 'Document ID',
      description: 'The ID of the document to edit.',
      required: true,
    }),
    tableStartIndex: Property.Number({
      displayName: 'Table Start Index',
      description: 'The character index of the start of the table in the document body. Obtain from Read Document (gdocs_get_document) — cannot be guessed.',
      required: true,
    }),
    rowIndex: Property.Number({
      displayName: 'Row Index',
      description: 'Zero-based row index of any cell in the column to delete. Obtain from Read Document (gdocs_get_document).',
      required: true,
    }),
    columnIndex: Property.Number({
      displayName: 'Column Index',
      description: 'Zero-based column index of the column to delete. Obtain from Read Document (gdocs_get_document).',
      required: true,
    }),
  },
  async run(context) {
    const { documentId, tableStartIndex, rowIndex, columnIndex } = context.propsValue;

    const { docs } = await googleDocsClient.create({ auth: context.auth });

    const request: docs_v1.Schema$Request = {
      deleteTableColumn: {
        tableCellLocation: {
          tableStartLocation: { index: tableStartIndex },
          rowIndex,
          columnIndex,
        },
      },
    };

    try {
      await docs.documents.batchUpdate({
        documentId,
        requestBody: { requests: [request] },
      });
      return { success: true, documentId, tableStartIndex, deletedColumnIndex: columnIndex };
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'delete the table column from' }));
    }
  },
});
