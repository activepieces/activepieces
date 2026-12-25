import { HttpMethod } from '@activepieces/pieces-common';
import { InputPropertyMap, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { heygenAuth } from './auth';
import { heygenApiCall, heygenListAll } from './client';
import { TemplateVariable } from './template-variables';

const CONNECT_PLACEHOLDER = 'Connect your HeyGen account first';

export const folderDropdown = Property.Dropdown({
	auth: heygenAuth,
	displayName: 'Folder',
	description:
		'HeyGen no longer lists folders. Switch to a dynamic value and enter a folder ID, such as folder_id from the finished video event.',
	required: false,
	advanced: true,
	refreshers: [],
	options: async ({ auth }) => {
		if (!auth) {
			return {
				disabled: true,
				options: [],
				placeholder: CONNECT_PLACEHOLDER,
			};
		}

		const options: Choice[] = [];
		return {
			disabled: false,
			options,
			placeholder: 'Folder list not available',
		};
	},
});

export const brandVoiceDropdown = Property.Dropdown({
	auth: heygenAuth,
	displayName: 'Brand Glossary',
	description: 'Your saved rules for how brand terms are said and translated.',
	required: false,
	refreshers: [],
	options: async ({ auth }) =>
		loadDropdown({
			apiKey: auth?.secret_text,
			subject: 'brand glossaries',
			emptyPlaceholder: 'No brand glossaries found',
			load: async (apiKey) => {
				const { items } = await heygenListAll<{ brand_glossary_id: string; name: string }>({
					apiKey,
					resourceUri: '/brand-glossaries',
					query: { limit: 100 },
					maxPages: 10,
				});
				return items.map((glossary) => ({
					label: glossary.name,
					value: glossary.brand_glossary_id,
				}));
			},
		}),
});

export const templateDropdown = Property.Dropdown({
	auth: heygenAuth,
	displayName: 'Template',
	description: 'Only templates with variables, made in the HeyGen editor, appear here.',
	required: true,
	refreshers: [],
	options: async ({ auth }) =>
		loadDropdown({
			apiKey: auth?.secret_text,
			subject: 'templates',
			emptyPlaceholder: 'No templates with variables found',
			load: async (apiKey) => {
				const { items } = await heygenListAll<{ id: string; name: string; aspect_ratio?: string | null }>({
					apiKey,
					resourceUri: '/templates',
					query: { limit: 100 },
					maxPages: 20,
				});
				return items.map((template) => ({
					label: template.aspect_ratio ? `${template.name} (${template.aspect_ratio})` : template.name,
					value: template.id,
				}));
			},
		}),
});

export const supportedLanguagesDropdown = Property.Dropdown({
	auth: heygenAuth,
	displayName: 'Target Language',
	description: 'The language to translate the video into.',
	required: true,
	refreshers: [],
	options: async ({ auth }) =>
		loadDropdown({
			apiKey: auth?.secret_text,
			subject: 'languages',
			emptyPlaceholder: 'No languages found',
			load: async (apiKey) => {
				const response = await heygenApiCall<{
					data: { languages: string[]; available_on_current_plan?: string[] | null };
				}>({
					apiKey,
					method: HttpMethod.GET,
					resourceUri: '/video-translations/languages',
					apiVersion: 'v3',
				});
				const { languages, available_on_current_plan: available } = response.data;
				return languages.map((language) => ({
					label: Array.isArray(available) && !available.includes(language) ? `${language} - not in your plan` : language,
					value: language,
				}));
			},
		}),
});

export const templateVariables = Property.DynamicProperties({
	auth: heygenAuth,
	displayName: 'Template Variables',
	refreshers: ['templateId'],
	required: false,
	props: async ({ auth, templateId }): Promise<InputPropertyMap> => {
		if (!auth || !templateId) return {};

		const apiKey = auth.secret_text;

		try {
			const response = await heygenApiCall<{
				data: { variables?: Record<string, TemplateVariable> | null };
			}>({
				apiKey,
				method: HttpMethod.GET,
				resourceUri: `/templates/${String(templateId)}`,
				apiVersion: 'v3',
			});
			const definitions = Object.entries(response.data.variables ?? {});
			const hasType = (type: string) => definitions.some(([, definition]) => definition.type === type);
			const [avatars, voices] = await Promise.all([
				hasType('character') ? listAvatarChoices(apiKey) : undefined,
				hasType('voice') ? listVoiceChoices(apiKey) : undefined,
			]);

			return Object.fromEntries(
				definitions.flatMap(([name, definition]): [string, InputPropertyMap[string]][] => {
					const field = variableField({ name, definition, avatars, voices });
					return field === undefined ? [] : [[name, field]];
				}),
			);
		} catch {
			return {
				load_error: Property.MarkDown({
					value: 'Could not load the variables of this template. Check your API key, or open the template in HeyGen and save it again.',
					variant: MarkdownVariant.WARNING,
				}),
			};
		}
	},
});

async function loadDropdown({
	apiKey,
	subject,
	emptyPlaceholder,
	load,
}: {
	apiKey: string | undefined;
	subject: string;
	emptyPlaceholder: string;
	load: (apiKey: string) => Promise<Choice[]>;
}) {
	if (!apiKey) {
		return { disabled: true, options: [], placeholder: CONNECT_PLACEHOLDER };
	}
	try {
		const options = await load(apiKey);
		return options.length === 0
			? { disabled: false, options, placeholder: emptyPlaceholder }
			: { disabled: false, options };
	} catch {
		return { disabled: true, options: [], placeholder: `Could not load ${subject}. Check your API key.` };
	}
}

function variableField({
	name,
	definition,
	avatars,
	voices,
}: {
	name: string;
	definition: TemplateVariable;
	avatars: ChoiceList | undefined;
	voices: ChoiceList | undefined;
}): InputPropertyMap[string] | undefined {
	switch (definition.type) {
		case 'text':
			return Property.LongText({
				displayName: name,
				required: false,
				description: definition.content
					? 'Leave empty to use the text saved in the template.'
					: "No text is saved in the template. If empty, the video shows the variable's name.",
			});
		case 'image':
			return Property.ShortText({
				displayName: name,
				required: false,
				description: "Public link to an image. Empty: the template's own image.",
				placeholder: 'https://example.com/image.png',
			});
		case 'video':
			return Property.ShortText({
				displayName: name,
				required: false,
				description: "Public link to a video. Empty: the template's own video.",
				placeholder: 'https://example.com/clip.mp4',
			});
		case 'audio':
			return Property.ShortText({
				displayName: name,
				required: false,
				description: "Public link to an audio file. Empty: the template's own audio.",
				placeholder: 'https://example.com/audio.mp3',
			});
		case 'character':
			return Property.StaticDropdown({
				displayName: name,
				required: false,
				description: withOverflowHint({
					description: "The avatar to show. Empty: the template's own avatar.",
					hint: ' Not listed? Switch to a dynamic value and enter an ID from List Avatars.',
					hasMore: avatars?.hasMore,
				}),
				options: { disabled: false, options: avatars?.options ?? [] },
			});
		case 'voice':
			return Property.StaticDropdown({
				displayName: name,
				required: false,
				description: withOverflowHint({
					description: "The voice to use. Empty: the template's own voice.",
					hint: ' Not listed? Switch to a dynamic value and enter an ID from List Voices.',
					hasMore: voices?.hasMore,
				}),
				options: { disabled: false, options: voices?.options ?? [] },
			});
		default:
			return undefined;
	}
}

function withOverflowHint({
	description,
	hint,
	hasMore,
}: {
	description: string;
	hint: string;
	hasMore: boolean | undefined;
}): string {
	return hasMore ? description + hint : description;
}

async function listAvatarChoices(apiKey: string): Promise<ChoiceList> {
	const { items, hasMore } = await listPrivateThenPublic<{ id: string; name: string; status?: string | null }>({
		apiKey,
		resourceUri: '/avatars/looks',
		filterKey: 'ownership',
		limit: 50,
	});
	return {
		options: items
			.filter((look) => !look.status || look.status === 'completed')
			.map((look) => ({ label: look.name, value: look.id })),
		hasMore,
	};
}

async function listVoiceChoices(apiKey: string): Promise<ChoiceList> {
	const { items, hasMore } = await listPrivateThenPublic<{
		voice_id: string;
		name: string;
		language?: string | null;
		status: string;
	}>({
		apiKey,
		resourceUri: '/models/audio/voices',
		filterKey: 'type',
		limit: 100,
	});
	return {
		options: items
			.filter((voice) => voice.status === 'ACTIVE')
			.map((voice) => ({
				label: voice.language ? `${voice.name} (${voice.language})` : voice.name,
				value: voice.voice_id,
			})),
		hasMore,
	};
}

async function listPrivateThenPublic<T>({
	apiKey,
	resourceUri,
	filterKey,
	limit,
}: {
	apiKey: string;
	resourceUri: string;
	filterKey: string;
	limit: number;
}): Promise<{ items: T[]; hasMore: boolean }> {
	const lists = await Promise.all(
		['private', 'public'].map((visibility) =>
			heygenListAll<T>({
				apiKey,
				resourceUri,
				query: { limit, [filterKey]: visibility },
				maxPages: 5,
			}),
		),
	);
	return {
		items: lists.flatMap((list) => list.items),
		hasMore: lists.some((list) => list.hasMore),
	};
}

type Choice = {
	label: string;
	value: string;
};

type ChoiceList = {
	options: Choice[];
	hasMore: boolean;
};
