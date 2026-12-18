import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { PieceAuth, PieceCategory, createPiece } from '@activepieces/pieces-framework';

import { findAgentsByWalletAction } from './lib/actions/find-agents-by-wallet';
import { getAgentAction } from './lib/actions/get-agent';
import { getAgentScoreAction } from './lib/actions/get-agent-score';
import { getVerificationAction } from './lib/actions/get-verification';
import { requestVerificationAction } from './lib/actions/request-verification';
import { ARL_API } from './lib/common/client';

export const arlProtocol = createPiece({
	displayName: 'ARL Protocol',
	description: "Check an AI agent's verified record before you hire or pay it, and have staked validators re-run and verify work on Base.",
	minimumSupportedRelease: '0.36.1',
	logoUrl: 'https://arlcoin.io/arl-logo-1024.png',
	auth: PieceAuth.None(),
	categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE, PieceCategory.DEVELOPER_TOOLS],
	authors: ['armanalabsai'],
	actions: [
		getAgentScoreAction,
		getAgentAction,
		findAgentsByWalletAction,
		requestVerificationAction,
		getVerificationAction,
		createCustomApiCallAction({
			baseUrl: () => ARL_API,
			props: {
				url: { description: `Full URL, or a path relative to ${ARL_API}`, placeholder: '/policies' },
				headers: { description: 'The ARL Agent API needs no authentication.' },
			},
		}),
	],
	triggers: [],
});
