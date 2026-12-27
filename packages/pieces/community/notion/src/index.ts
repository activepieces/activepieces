import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { notionAuth } from './lib/auth';
import { notionAiActions } from './lib/actions/ai';
import { notionClient } from './lib/common/client';
import { appendToPageAction } from './lib/actions/append-to-page';
import { createDatabaseItemAction } from './lib/actions/create-database-item';
import { createPageAction } from './lib/actions/create-page';
import { updateDatabaseItemAction } from './lib/actions/update-database-item';
import { newDatabaseItemTrigger } from './lib/triggers/new-database-item';
import { updatedDatabaseItemTrigger } from './lib/triggers/updated-database-item';
import { newCommentTrigger } from './lib/triggers/new-comment';
import { updatedPageTrigger } from './lib/triggers/updated-page';
import { findDatabaseItemAction } from './lib/actions/find-database-item';
import { getPageOrBlockChildrenAction } from './lib/actions/get-page-or-block-children';
import { archiveDatabaseItemAction } from './lib/actions/archive-database-item';
import { restoreDatabaseItemAction } from './lib/actions/restore-database-item';
import { addCommentAction } from './lib/actions/add-comment';
import { retrieveDatabaseAction } from './lib/actions/retrieve-database';
import { getPageCommentsAction } from './lib/actions/get-page-comments';
import { findPageAction } from './lib/actions/find-page';
import { listDatabasesAction } from './lib/actions/list-databases';
import { listDatabasePagesAction } from './lib/actions/list-database-pages';

export const notion = createPiece({
  displayName: 'Notion',
  description: 'The all-in-one workspace',
  logoUrl: 'https://cdn.activepieces.com/pieces/notion.png',
  categories: [PieceCategory.PRODUCTIVITY],
  minimumSupportedRelease: '0.88.2',
  authors: [
    'ShayPunter',
    'kishanprmr',
    'MoShizzle',
    'khaledmashaly',
    'abuaboud',
    'AdamSelene',
    'ezhil56x',
    'onyedikachi-david',
  ],
  auth: notionAuth,
  actions: [
    listDatabasesAction,
    createDatabaseItemAction,
    updateDatabaseItemAction,
    findDatabaseItemAction,
    listDatabasePagesAction,
    createPageAction,
    appendToPageAction,
    getPageOrBlockChildrenAction,
    archiveDatabaseItemAction,
    restoreDatabaseItemAction,
    addCommentAction,
    retrieveDatabaseAction,
    getPageCommentsAction,
    findPageAction,
    ...notionAiActions,
    createCustomApiCallAction({
      baseUrl: () => notionClient.baseUrl(),
      auth: notionAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${notionClient.getToken({ auth })}`,
      }),
      props: {
        url: {
          description: `Full URL, or a path relative to ${notionClient.baseUrl()}`,
          placeholder: '/users/me',
        },
        headers: {
          description:
            'Add Notion-Version, e.g. 2022-02-22. Authorization is added for you.',
        },
      },
    }),
  ],
  triggers: [
    newDatabaseItemTrigger,
    updatedDatabaseItemTrigger,
    newCommentTrigger,
    updatedPageTrigger,
  ],
});
