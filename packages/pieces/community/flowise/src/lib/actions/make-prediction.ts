import { createAction, Property } from '@activepieces/pieces-framework';

import { flowiseAuth } from '../auth';
import { flowiseApi } from '../common/api';
import { makePredictionOutputSchema } from '../output-schemas';

export const makePredictionAction = createAction({
	name: 'make_prediction',
	outputSchema: makePredictionOutputSchema,
	classification: 'WRITE',
	displayName: 'Make Prediction',
	description: 'Send a question to a Flowise chatflow and get its answer.',
	audience: 'both',
	aiMetadata: {
		description:
			'Sends a question/input to a specific Flowise chatflow by its Chatflow ID and returns the prediction, optionally passing prior conversation history and runtime override config. Use to invoke a deployed Flowise AI workflow (chatbot, RAG, agent) for inference. Requires the target Chatflow ID; not idempotent since each call generates a fresh model response.',
		idempotent: false,
	},
	auth: flowiseAuth,
	propertyGroups: [
		{ key: 'destination', display: 'section', label: 'Send to', icon: 'send', props: ['chatflow_id'] },
		{ key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['input'] },
	],
	props: {
		chatflow_id: Property.ShortText({
			displayName: 'Chatflow ID',
			description: 'Open the chatflow in Flowise and copy the last part of its URL.',
			placeholder: '3c9e7d2a-1b4f-4e8a-9d6c-5f2b8a7e1c04',
			required: true,
		}),
		input: Property.ShortText({
			displayName: 'Question',
			description: "Sent to the chatflow as the user's message.",
			placeholder: 'What is your refund policy?',
			required: true,
		}),
		history: Property.Json({
			displayName: 'Chat History',
			description:
				'Earlier messages, e.g. [{"role": "userMessage", "content": "Hi"}]. Bot replies use "apiMessage".',
			required: false,
			advanced: true,
		}),
		overrideConfig: Property.Json({
			displayName: 'Override Config',
			description:
				'Settings to override, e.g. {"sessionId": "abc"}. Other settings must be allowed in Flowise under Settings → Configuration → Security.',
			required: false,
			advanced: true,
		}),
	},
	async run(ctx) {
		return await flowiseApi.createPrediction({
			auth: ctx.auth,
			chatflowId: ctx.propsValue.chatflow_id,
			question: ctx.propsValue.input,
			history: ctx.propsValue.history,
			overrideConfig: ctx.propsValue.overrideConfig,
		});
	},
});
