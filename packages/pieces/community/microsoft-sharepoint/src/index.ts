import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { getGraphBaseUrl } from './lib/common/microsoft-cloud';
import {
  createPiece,
  OAuth2PropertyValue,
} from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';

import { createFolderAction } from './lib/actions/create-folder';
import { createListAction } from './lib/actions/create-list';
import { createListItemAction } from './lib/actions/create-list-item';
import { deleteListItemAction } from './lib/actions/delete-list-item';
import { findListItemAction } from './lib/actions/search-list-item';
import { updateListItemAction } from './lib/actions/update-list-item';
import { uploadFile } from './lib/actions/upload-file';

import { copyItemAction } from './lib/actions/copy-item';
import { copyItemWithinSiteAction } from './lib/actions/copy-item-within-site';
import { findFileAction } from './lib/actions/find-file';
import { getFolderContentsAction } from './lib/actions/get-folder-contents';
import { getSiteInformationAction } from './lib/actions/get-site-information';
import { findSiteAction } from './lib/actions/find-site';
import { moveFileAction } from './lib/actions/move-file';
import { publishPageAction } from './lib/actions/publish-page';

import { microsoftSharePointAiActions } from './lib/actions/ai';
import { microsoftSharePointAuth } from './lib/auth';
import { newFileInFolderTrigger } from './lib/triggers/new-file-in-folder';
import { newFileInSubfoldersTrigger } from './lib/triggers/new-file-in-subfolders';
import { newListTrigger } from './lib/triggers/new-list';
import { newListItemTrigger } from './lib/triggers/new-list-item';
import { newOrUpdatedFileTrigger } from './lib/triggers/new-or-updated-file';
import { newOrUpdatedFolderTrigger } from './lib/triggers/new-or-updated-folder';
import { newOrUpdatedListTrigger } from './lib/triggers/new-or-updated-list';
import { updatedListItemTrigger } from './lib/triggers/updated-list-item';

export const microsoftSharePoint = createPiece({
  displayName: 'Microsoft SharePoint',
  auth: microsoftSharePointAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/microsoft-sharepoint.png',
  categories: [PieceCategory.CONTENT_AND_FILES],
  authors: ['kishanprmr', 'pranith124', 'onyedikachi-david', 'Talaljaber'],
  actions: [
    createFolderAction,
    createListAction,
    createListItemAction,
    updateListItemAction,
    deleteListItemAction,
    findListItemAction,
    uploadFile,
    publishPageAction,
    copyItemAction,
    copyItemWithinSiteAction,
    moveFileAction,
    findFileAction,
    getFolderContentsAction,
    getSiteInformationAction,
    findSiteAction,
    ...microsoftSharePointAiActions,
    createCustomApiCallAction({
      auth: microsoftSharePointAuth,
      baseUrl: (auth) => {
        const cloud = (auth as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
        return getGraphBaseUrl(cloud) + '/v1.0';
      },
      props: {
        url: {
          description: 'Full URL, or a path relative to /v1.0 on Microsoft Graph.',
          placeholder: '/sites/root/lists',
        },
      },
      authMapping: async (auth) => ({
        Authorization: `Bearer ${(auth as OAuth2PropertyValue).access_token}`,
      }),
    }),
  ],
  triggers: [
    newFileInFolderTrigger,
    newFileInSubfoldersTrigger,
    newOrUpdatedFileTrigger,
    newOrUpdatedFolderTrigger,
    newListItemTrigger,
    updatedListItemTrigger,
    newListTrigger,
    newOrUpdatedListTrigger,
  ],
});
