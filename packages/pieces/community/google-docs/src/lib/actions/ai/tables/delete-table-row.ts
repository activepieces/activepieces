import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { Property, createAction } from '@activepieces/pieces-framework';
import type { docs_v1 } from '../../../common/types';
import { deleteTableRowActionOutputSchema } from '../../../output-schemas';

export const deleteTableRowAction = createAction({
  auth: googleDocsAuth,
  name: 'delete_table_row',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Table Row',
  description: 'Delete a row from a table in a Google Docs document',
  audience: 'ai',
  aiMetadata: {
    description:
      'Permanently deletes a row from a table in a Google Docs document. The row to delete is addressed by the table\'s start index plus the row and column coordinates of a cell in that row. A cell merged across several rows is refused, because Google would delete every row it spans: point at a cell in the row that is not merged, or unmerge first. All three index values (tableStartIndex, rowIndex, columnIndex) must be obtained from Read Document (gdocs_get_document) — they cannot be guessed. Destructive and not idempotent: all content in the row is permanently removed.',
    idempotent: false,
  },
  outputSchema: deleteTableRowActionOutputSchema,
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
      description: 'Zero-based row index of the row to delete. Obtain from Read Document (gdocs_get_document).',
      required: true,
    }),
    columnIndex: Property.Number({
      displayName: 'Column Index',
      description: 'Zero-based column index of any cell in the row to delete. Obtain from Read Document (gdocs_get_document).',
      required: true,
    }),
  },
  async run(context) {
    const { documentId, tableStartIndex, rowIndex, columnIndex } = context.propsValue;

    const { docs } = await googleDocsClient.create({ auth: context.auth });

    let mergedCell: { rowSpan: number; columnSpan: number } | null;
    try {
      const response = await docs.documents.get({ documentId });
      mergedCell = googleDocsUtils.findMergedCell({ document: response.data, tableStartIndex, rowIndex, columnIndex });
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'read' }));
    }
    if (mergedCell && mergedCell.rowSpan > 1) {
      throw new Error(
        `The cell at row ${rowIndex}, column ${columnIndex} is part of a cell merged across ${mergedCell.rowSpan} rows, so Google would delete all ${mergedCell.rowSpan} rows. Point at a cell in this row that is not merged, or unmerge the cells first with Unmerge Table Cells.`
      );
    }

    const request: docs_v1.Schema$Request = {
      deleteTableRow: {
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
      return { success: true, documentId, tableStartIndex, deletedRowIndex: rowIndex };
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'delete the table row from' }));
    }
  },
});
