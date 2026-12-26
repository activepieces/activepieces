import { createAction, Property } from '@activepieces/pieces-framework';
import { ADDRESS, arlGet } from '../common/client';

export const findAgentsByWalletAction = createAction({
	name: 'find_agents_by_wallet',
	displayName: 'Check a Wallet Before Paying',
	description: 'List the ARL-verified agents a wallet stands behind, with their scores. An empty list means the wallet has no ARL record.',
	props: {
		wallet: Property.ShortText({
			displayName: 'Wallet Address',
			description: 'The address you are about to pay, 0x followed by 40 hex characters.',
			required: true,
		}),
	},
	async run({ propsValue }) {
		const wallet = propsValue.wallet.trim();
		if (!ADDRESS.test(wallet)) throw new Error('Enter a 0x address of 40 hex characters.');
		return await arlGet(`/agents/by-wallet/${wallet}`);
	},
});
