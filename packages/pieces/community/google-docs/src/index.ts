import { createPiece } from '@activepieces/pieces-framework';

import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { PieceCategory } from '@activepieces/pieces-framework';
import { createDocumentAction } from './lib/actions/create-document';
import { createDocumentBasedOnTemplateAction } from './lib/actions/create-document-based-on-template';
import { readDocumentAction } from './lib/actions/read-document';
import { findDocumentAction } from './lib/actions/find-document';
import { appendTextAction } from './lib/actions/append-text';
import { googleDocsAiActions } from './lib/actions/ai';
import { newDocumentTrigger } from './lib/triggers/new-document';
import { googleDocsAuth } from './lib/auth';
import { googleDocsClient } from './lib/common/client';
import type { GoogleDocsAuthValue } from './lib/common/types';

export { googleDocsAuth } from './lib/auth';
export type { GoogleDocsAuthValue } from './lib/common/types';

export const googleDocs = createPiece({
	displayName: 'Google Docs',
	description: 'Create and edit documents online',
	minimumSupportedRelease: '0.88.2',
	logoUrl: 'https://cdn.activepieces.com/pieces/google-docs.png',
	categories: [PieceCategory.CONTENT_AND_FILES],
	authors: [
		'pfernandez98',
		'kishanprmr',
		'MoShizzle',
		'khaledmashaly',
		'abuaboud',
		'AbdullahBitar',
		'Kevinyu-alan'
	],
	auth: googleDocsAuth,
	actions: [
		createDocumentAction,
		createDocumentBasedOnTemplateAction,
		readDocumentAction,
		findDocumentAction,
		...googleDocsAiActions,
		createCustomApiCallAction({
			baseUrl: () => googleDocsClient.baseUrl(),
			auth: googleDocsAuth,
			authMapping: async (auth) => ({
				Authorization: `Bearer ${await googleDocsClient.getAccessToken({ auth })}`,
			}),
		}),
		appendTextAction,
	],
	triggers: [newDocumentTrigger],
});

export const getAccessToken = async (auth: GoogleDocsAuthValue): Promise<string> =>
	await googleDocsClient.getAccessToken({ auth });
