import { addCommentAction } from './add-comment';
import { appendToPageAction } from './append-to-page';
import { archiveDatabaseItemAction } from './archive-database-item';
import { archivePageAction } from './archive-page';
import { createDatabaseAction } from './create-database';
import { createDatabaseItemAction } from './create-database-item';
import { createPageAction } from './create-page';
import { deleteBlockAction } from './delete-block';
import { findDatabaseItemAction } from './find-database-item';
import { getBlockChildrenAction } from './get-block-children';
import { getDatabaseAction } from './get-database';
import { getPageAction } from './get-page';
import { getPageCommentsAction } from './get-page-comments';
import { getUserAction } from './get-user';
import { listUsersAction } from './list-users';
import { movePageAction } from './move-page';
import { queryDatabaseAction } from './query-database';
import { restoreDatabaseItemAction } from './restore-database-item';
import { searchAction } from './search';
import { updateBlockAction } from './update-block';
import { updateDatabaseItemAction } from './update-database-item';
import { updateDatabaseSchemaAction } from './update-database-schema';

export const notionAiActions = [
  createPageAction,
  getPageAction,
  archivePageAction,
  movePageAction,
  appendToPageAction,
  getBlockChildrenAction,
  updateBlockAction,
  deleteBlockAction,
  addCommentAction,
  getPageCommentsAction,
  searchAction,
  listUsersAction,
  getUserAction,
  getDatabaseAction,
  queryDatabaseAction,
  createDatabaseAction,
  updateDatabaseSchemaAction,
  createDatabaseItemAction,
  updateDatabaseItemAction,
  findDatabaseItemAction,
  archiveDatabaseItemAction,
  restoreDatabaseItemAction,
];
