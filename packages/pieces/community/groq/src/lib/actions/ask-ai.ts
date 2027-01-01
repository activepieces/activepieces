import { createAction, MarkdownVariant, Property, StoreScope, tryCatch } from '@activepieces/pieces-framework';
import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import * as z from 'zod/mini';
import { groqAuth } from '../auth';
import { groqClient } from '../common/client';
import { groqConversation } from '../common/conversation';
import { groqProps } from '../common/props';
import type { GroqAuthValue, GroqChatCompletion, GroqChatMessage } from '../common/types';
import { groqUtils } from '../common/utils';
import { askAiActionOutputSchema } from '../output-schemas';

export const askAiAction = createAction({
  audience: 'human',
	auth: groqAuth,
	name: 'ask-ai',
	classification: 'READ',
	displayName: 'Ask AI',
	description: 'Send a question or instruction to a Groq model and get a text reply.',
	aiMetadata: { description: 'Sends a prompt to a Groq-hosted chat model (Whisper speech models are excluded from the model list) and returns the generated text, the reasoning when the model shares it, whether the reply was cut off at the token limit, and the model that answered, with optional sampling controls and a roles array for system instructions. When Groq no longer offers the chosen model to the account, a replacement answers for a few older Llama and Qwen models; any other retired model fails with Groq\'s error. Runs stateless by default, or shares conversation history across runs and flows when a memory key is set; the oldest messages are dropped when that history gets too long for Groq or for storage. Pick the sibling Transcribe Audio or Translate Audio actions when the input is a sound file rather than text. Requires a model, a question, and a maximum token count; not idempotent: each call produces a fresh completion and, when a memory key is set, appends to the stored project-scoped history.', idempotent: false },
	propertyGroups: [
		{ key: 'settings', display: 'section', label: 'Settings', icon: 'sliders', props: ['model', 'maxTokens'] },
		{ key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['prompt'] },
		{ key: 'history', display: 'section', label: 'History', icon: 'inbox', props: ['memoryKey', 'memoryInfo'] },
	],
	props: {
		model: groqProps.chatModel({ required: true }),
		prompt: Property.LongText({
			displayName: 'Question',
			description: 'What you want the model to answer or do.',
			placeholder: 'e.g. Summarize this email in three bullet points',
			required: true,
		}),
		temperature: Property.Number({
			displayName: 'Temperature',
			required: false,
			description: 'From 0 to 2. Lower is more focused, higher is more varied.',
			defaultValue: 0.9,
			advanced: true,
		}),
		maxTokens: Property.Number({
			displayName: 'Maximum Tokens',
			required: true,
			description: 'Longest reply, reasoning included. One token is about 4 characters.',
			defaultValue: 2048,
		}),
		topP: Property.Number({
			displayName: 'Top P',
			required: false,
			description: 'From 0 to 1. Adjust this or Temperature, not both.',
			defaultValue: 1,
			advanced: true,
		}),
		frequencyPenalty: Property.Number({
			displayName: 'Frequency Penalty',
			required: false,
			description: 'From -2 to 2. Groq models do not support this yet.',
			defaultValue: 0,
			advanced: true,
		}),
		presencePenalty: Property.Number({
			displayName: 'Presence Penalty',
			required: false,
			description: 'From -2 to 2. Groq models do not support this yet.',
			defaultValue: 0.6,
			advanced: true,
		}),
		memoryKey: Property.ShortText({
			displayName: 'Conversation Memory ID',
			description: 'Runs that share this ID continue one conversation. Its oldest messages are dropped when it gets too long. Empty: no memory.',
			placeholder: 'e.g. support-chat-42',
			required: false,
		}),
		memoryInfo: Property.MarkDown({ value: 'Saved for the whole project, so other flows that use this ID join the same conversation.', variant: MarkdownVariant.INFO }),
		roles: Property.Json({
			displayName: 'Roles',
			required: false,
			description: 'Messages sent before the question, such as a system instruction.',
			advanced: true,
			defaultValue: [{ role: 'system', content: 'You are a helpful assistant.' }],
		}),
	},
	outputSchema: askAiActionOutputSchema,
	async run({ auth, propsValue, store }) {
		const {
			model,
			temperature,
			maxTokens,
			topP,
			frequencyPenalty,
			presencePenalty,
			prompt,
			memoryKey,
		} = propsValue;

		const storedHistory = memoryKey
			? (await store.get<GroqChatMessage[]>(memoryKey, StoreScope.PROJECT)) ?? []
			: [];
		const question: GroqChatMessage = { role: 'user', content: prompt };

		const rolesArray = z
			.array(z.object({ role: z.string(), content: z.unknown() }))
			.parse(groqUtils.isSet(propsValue.roles) ? propsValue.roles : []);
		const roles: GroqChatMessage[] = rolesArray.map((item) => {
			const rolesEnum = ['system', 'user', 'assistant'];
			if (!rolesEnum.includes(item.role)) {
				throw new Error('The only available roles are: [system, user, assistant]');
			}

			return {
				role: item.role,
				content: item.content,
			};
		});

		const { completion, answeredBy, history } = await completeChat({
			auth,
			model,
			roles,
			history: groqConversation.toSaved({ messages: storedHistory }),
			question,
			settings: {
				temperature,
				top_p: topP,
				frequency_penalty: frequencyPenalty,
				presence_penalty: presencePenalty,
				max_completion_tokens: maxTokens,
			},
		});

		const [choice] = completion.choices;
		const { think, answer } = groqConversation.readReply({ choice });

		if (memoryKey) {
			const { role, reasoning } = choice.message;
			const reply = groqConversation.toSaved({ messages: [{ role, content: answer, reasoning }] });
			const conversation = groqConversation.fitStore({ messages: [...history, question, ...reply] });
			if (conversation.length > 0) {
				await store.put(memoryKey, conversation, StoreScope.PROJECT);
			}
		}

		return [
			{
				Think: think,
				Content: answer,
				Truncated: choice.finish_reason === 'length',
				Model: answeredBy,
			},
		];
	},
});

async function completeChat({
	auth,
	model,
	roles,
	history,
	question,
	settings,
	cuts = 0,
}: CompleteChatParams): Promise<CompleteChatResult> {
	const { data: completion, error } = await tryCatch(() =>
		groqClient.request<GroqChatCompletion>({
			auth,
			method: HttpMethod.POST,
			path: '/chat/completions',
			body: groqUtils.requestBody({
				fields: {
					model,
					messages: [...roles, ...groqConversation.toRequest({ messages: history }), question],
					...settings,
				},
			}),
		})
	);
	if (!error) {
		return { completion, answeredBy: completion.model ?? model, history };
	}

	const replacement = RETIRED_MODEL_REPLACEMENTS[model];
	if (replacement && isModelGone({ error })) {
		return await completeChat({ auth, model: replacement, roles, history, question, settings, cuts });
	}
	if (history.length > 0 && cuts < MAX_HISTORY_CUTS && isRequestTooLarge({ error })) {
		const isLastCut = cuts === MAX_HISTORY_CUTS - 1;
		return await completeChat({
			auth,
			model,
			roles,
			history: isLastCut ? [] : groqConversation.dropOldestHalf({ messages: history }),
			question,
			settings,
			cuts: cuts + 1,
		});
	}
	throw error;
}

function isRequestTooLarge({ error }: { error: Error }): boolean {
	if (!(error instanceof HttpError)) {
		return false;
	}
	const { status } = error.response;
	return status === 413 || (status === 400 && errorCode({ error }) === 'context_length_exceeded');
}

function isModelGone({ error }: { error: Error }): boolean {
	if (!(error instanceof HttpError)) {
		return false;
	}
	const { status } = error.response;
	const code = errorCode({ error });
	return (
		(status === 404 && code === 'model_not_found') ||
		(status === 400 && code === 'model_decommissioned')
	);
}

function errorCode({ error }: { error: HttpError }): string | undefined {
	return groqErrorBody.safeParse(error.response.body).data?.error.code;
}

const groqErrorBody = z.object({ error: z.object({ code: z.string() }) });

const MAX_HISTORY_CUTS = 5;

const RETIRED_MODEL_REPLACEMENTS: Record<string, string> = {
	'llama-3.1-70b-versatile': 'openai/gpt-oss-120b',
	'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
	'meta-llama/llama-4-scout-17b-16e-instruct': 'openai/gpt-oss-120b',
	'qwen/qwen3-32b': 'openai/gpt-oss-120b',
	'qwen/qwen3.6-27b': 'qwen/qwen3.8-27b',
	'llama-3.1-8b-instant': 'openai/gpt-oss-20b',
};

type CompleteChatParams = {
	auth: GroqAuthValue;
	model: string;
	roles: GroqChatMessage[];
	history: GroqChatMessage[];
	question: GroqChatMessage;
	settings: Record<string, number | undefined>;
	cuts?: number;
};

type CompleteChatResult = {
	completion: GroqChatCompletion;
	answeredBy: string;
	history: GroqChatMessage[];
};
