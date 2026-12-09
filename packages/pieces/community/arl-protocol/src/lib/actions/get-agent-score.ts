import { createAction, Property } from '@activepieces/pieces-framework';
import { AGENT_ID, arlGet } from '../common/client';

export const getAgentScoreAction = createAction({
	name: 'get_agent_score',
	displayName: 'Get Agent Score',
	description: "Read an AI agent's ARL trust score, built from its work that staked validators re-ran and approved on Base.",
	props: {
		agentId: Property.ShortText({
			displayName: 'Agent ID',
			description: 'The ERC-8004 agent number on Base, for example 1221687.',
			required: true,
		}),
	},
	async run({ propsValue }) {
		const id = propsValue.agentId.trim();
		if (!AGENT_ID.test(id)) throw new Error('Agent ID must be a whole number.');
		return await arlGet(`/agents/${id}/score`);
	},
});
