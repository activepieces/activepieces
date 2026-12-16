import { createPiece, PieceAuth, PieceCategory } from '@activepieces/pieces-framework';
import { clearFields } from './lib/actions/clear-fields';
import { clearTable } from './lib/actions/clear-table';
import { createRecords } from './lib/actions/create-records';
import { createTable } from './lib/actions/create-table';
import { deleteRecords } from './lib/actions/delete-records';
import { deleteTable } from './lib/actions/delete-table';
import { downloadTable } from './lib/actions/download-table';
import { findRecords } from './lib/actions/find-records';
import { getRecord } from './lib/actions/get-record';
import { updateRecord } from './lib/actions/update-record';
import { deletedRecordTrigger } from './lib/triggers/deleted-record';
import { newRecordTrigger } from './lib/triggers/new-record';
import { updatedRecordTrigger } from './lib/triggers/updated-record';

export const tablesV2 = createPiece({
  displayName: 'Tables V2',
  description: 'Store records in Activepieces Tables, and find, change and delete them.',
  logoUrl: 'https://cdn.activepieces.com/pieces/new-core/tables.svg',
  categories: [PieceCategory.CORE],
  minimumSupportedRelease: '0.96.0',
  authors: ['AbdulTheActivePiecer'],
  auth: PieceAuth.None(),
  actions: [createTable, deleteTable, createRecords, findRecords, getRecord, updateRecord, clearFields, deleteRecords, clearTable, downloadTable],
  triggers: [newRecordTrigger, updatedRecordTrigger, deletedRecordTrigger],
});
