import { createPiece } from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';

// Actions
import { addRowToSheet } from './lib/actions/add-row-to-sheet';
import { updateRow } from './lib/actions/update-row';
import { attachFileToRow } from './lib/actions/attach-file-to-row';
import { findRowsByQuery } from './lib/actions/find-rows-by-query';
import { findAttachmentByRowId } from './lib/actions/find-attachment-by-row-id';
import { findSheetByName } from './lib/actions/find-sheet-by-name';

// Webhook Triggers
import { newRowAddedTrigger } from './lib/triggers/new-row-trigger';
import { updatedRowTrigger } from './lib/triggers/updated-row-trigger';
import { newAttachmentTrigger } from './lib/triggers/new-attachment-trigger';
import { newCommentTrigger } from './lib/triggers/new-comment-trigger';
import { smartsheetAuth } from './lib/auth';

export const smartsheet = createPiece({
	displayName: 'Smartsheet',
	description:
		'Dynamic work execution platform for teams to plan, capture, manage, automate, and report on work at scale.',
	auth: smartsheetAuth,
	minimumSupportedRelease: '0.88.2',
	logoUrl: 'https://cdn.activepieces.com/pieces/smartsheet.png',
	categories: [PieceCategory.PRODUCTIVITY],
	authors: ['onyedikachi-david', 'kishanprmr', 'Talaljaber'],
	actions: [
		addRowToSheet,
		updateRow,
		attachFileToRow,
		findRowsByQuery,
		findAttachmentByRowId,
		findSheetByName,
	],
	triggers: [newRowAddedTrigger, updatedRowTrigger, newAttachmentTrigger, newCommentTrigger],
});
