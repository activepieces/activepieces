import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { Property, createAction } from '@activepieces/pieces-framework';
import type { docs_v1 } from '../../../common/types';
import { unmergeTableCellsActionOutputSchema } from '../../../output-schemas';

export const unmergeTableCellsAction = createAction({
  auth: googleDocsAuth,
  name: 'unmerge_table_cells',
  classification: 'WRITE',
  displayName: 'Unmerge Table Cells',
  description: 'Unmerge previously merged table cells in a Google Docs document',
  audience: 'ai',
  aiMetadata: {
    description:
      'Unmerges a range of previously merged table cells in a Google Docs document. The range is specified by the anchor cell (rowIndex, columnIndex) and the span (rowSpan, columnSpan) to unmerge. Requires the table start index from Read Document — cannot be guessed. Idempotent: unmerging already-unmerged cells is a no-op.',
    idempotent: true,
  },
  outputSchema: unmergeTableCellsActionOutputSchema,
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
      description: 'Zero-based row index of the top-left anchor cell of the merged region.',
      required: true,
    }),
    columnIndex: Property.Number({
      displayName: 'Column Index',
      description: 'Zero-based column index of the top-left anchor cell of the merged region.',
      required: true,
    }),
    rowSpan: Property.Number({
      displayName: 'Row Span',
      description: 'Number of rows covered by the merged region to unmerge.',
      required: true,
    }),
    columnSpan: Property.Number({
      displayName: 'Column Span',
      description: 'Number of columns covered by the merged region to unmerge.',
      required: true,
    }),
  },
  async run(context) {
    const { documentId, tableStartIndex, rowIndex, columnIndex, rowSpan, columnSpan } = context.propsValue;
    const { docs } = await googleDocsClient.create({ auth: context.auth });

    const request: docs_v1.Schema$Request = {
      unmergeTableCells: {
        tableRange: {
          tableCellLocation: {
            tableStartLocation: { index: tableStartIndex },
            rowIndex,
            columnIndex,
          },
          rowSpan,
          columnSpan,
        },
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
        rowSpan,
        columnSpan,
      };
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'unmerge table cells in' }));
    }
  },
});
