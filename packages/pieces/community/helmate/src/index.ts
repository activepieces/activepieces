import { PieceCategory, createPiece } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { helmateAuth } from './lib/common/auth';
import { HELMATE_BASE } from './lib/common/client';
import { getMe } from './lib/actions/get-me';
import { listProjects } from './lib/actions/list-projects';
import { createExpense } from './lib/actions/create-expense';
import { createWorkDiary } from './lib/actions/create-work-diary';

export { helmateAuth };

export const helmate = createPiece({
	displayName: 'Helmate',
	description: 'Construction management for small contractors',
	auth: helmateAuth,
	minimumSupportedRelease: '0.36.1',
	categories: [PieceCategory.PRODUCTIVITY],
	logoUrl: 'https://helmate.ai/favicon.ico',
	authors: ['yanivnizry'],
	actions: [
		getMe,
		listProjects,
		createExpense,
		createWorkDiary,
		createCustomApiCallAction({
			baseUrl: () => HELMATE_BASE,
			auth: helmateAuth,
			authMapping: async (auth) => ({
				Authorization: `Bearer ${auth}`,
			}),
		}),
	],
	triggers: [],
});
