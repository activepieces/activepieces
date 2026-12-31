import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { heygenAuth } from '../common/auth';
import { heygenApiCall } from '../common/client';
import {
	folderDropdown,
	brandVoiceDropdown,
	templateDropdown,
	templateVariables,
} from '../common/props';
import {
	buildTemplateVariables,
	resolveDimension,
	TemplateVariable,
} from '../common/template-variables';

export const createVideoFromTemplateAction = createAction({
	auth: heygenAuth,
	name: 'create-video-from-template',
	classification: 'WRITE',
	displayName: 'Create Video from Template',
	description: 'Create a video using a selected template.',
	audience: 'both',
	aiMetadata: {
		description: 'Submits a new HeyGen avatar-video render from an existing template, filling in the template variables (text, image/video/audio URLs, character, voice). Use to programmatically generate videos at scale from a reusable template; requires a valid template ID and produces a new render each call (not idempotent). Rendering is asynchronous — poll Retrieve Video Status or use the completion trigger for the finished output.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'template',
			display: 'section',
			label: 'Template',
			icon: 'file',
			props: ['info', 'templateId', 'variables'],
		},
		{
			key: 'details',
			display: 'section',
			label: 'Video details',
			icon: 'type',
			props: ['title', 'brandVoiceId', 'caption', 'includeGif', 'enableSharing'],
		},
		{
			key: 'size',
			display: 'section',
			label: 'Video size',
			icon: 'sliders',
			props: ['sizeInfo', 'dimensionWidth', 'dimensionHeight'],
		},
	],
	props: {
		info: Property.MarkDown({
			value:
				'This step returns a Video ID right away while HeyGen renders the video. To get the finished video, use the New Avatar Video Event (Success) trigger or Retrieve Video Status.',
			variant: MarkdownVariant.INFO,
		}),
		templateId: templateDropdown,
		variables: templateVariables,
		title: Property.ShortText({
			displayName: 'Video Title',
			required: true,
			description: "Shown as the video's name in HeyGen.",
			placeholder: 'Welcome video',
		}),
		brandVoiceId: brandVoiceDropdown,
		caption: Property.Checkbox({
			displayName: 'Enable Captions',
			required: false,
			defaultValue: false,
			description: 'Burns captions into the video.',
		}),
		includeGif: Property.Checkbox({
			displayName: 'Include GIF Preview',
			required: false,
			defaultValue: false,
			description: 'Adds a GIF preview link to the finished video event.',
		}),
		enableSharing: Property.Checkbox({
			displayName: 'Enable Public Sharing',
			required: false,
			defaultValue: false,
			description: 'Anyone with the link can watch the video.',
		}),
		sizeInfo: Property.MarkDown({
			value:
				"Even numbers from 128 to 4096, in the same shape as the template. If you leave 1280 x 720 and the template is not 16:9, the template's own size is used.",
			variant: MarkdownVariant.INFO,
		}),
		dimensionWidth: Property.Number({
			displayName: 'Video Width',
			required: false,
			defaultValue: 1280,
			width: 'half',
		}),
		dimensionHeight: Property.Number({
			displayName: 'Video Height',
			required: false,
			defaultValue: 720,
			width: 'half',
		}),
		folderId: folderDropdown,
		callbackUrl: Property.ShortText({
			displayName: 'Callback URL',
			required: false,
			description: 'HeyGen sends the result to this URL when the video is ready.',
			placeholder: 'https://example.com/webhook',
			advanced: true,
		}),
	},
	async run({ propsValue, auth }) {
		const {
			templateId,
			title,
			caption,
			includeGif,
			enableSharing,
			folderId,
			brandVoiceId,
			callbackUrl,
			dimensionWidth,
			dimensionHeight,
		} = propsValue;

		const template = await heygenApiCall<{
			data: {
				aspect_ratio?: string | null;
				variables?: Record<string, TemplateVariable>;
			};
		}>({
			apiKey: auth.secret_text,
			method: HttpMethod.GET,
			resourceUri: `/templates/${encodeURIComponent(templateId)}`,
			apiVersion: 'v3',
		});

		const body: Record<string, unknown> = {
			title,
			variables: buildTemplateVariables({
				definitions: template.data.variables ?? {},
				values: propsValue.variables ?? {},
			}),
			caption: caption === true,
			include_gif: includeGif === true,
			enable_sharing: enableSharing === true,
		};

		if (folderId) body['folder_id'] = folderId;
		if (brandVoiceId) body['brand_glossary_id'] = brandVoiceId;
		if (callbackUrl) body['callback_url'] = callbackUrl;

		const dimension = resolveDimension({
			width: dimensionWidth,
			height: dimensionHeight,
			aspectRatio: template.data.aspect_ratio,
		});
		if (dimension) body['dimension'] = dimension;

		const response = await heygenApiCall<{ data: { id: string } }>({
			apiKey: auth.secret_text,
			method: HttpMethod.POST,
			resourceUri: `/templates/${encodeURIComponent(templateId)}`,
			body,
			apiVersion: 'v3',
		});

		return { ...response, data: { ...response.data, video_id: response.data.id } };
	},
});
