import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { heygenApiCall } from '../common/client';
import { heygenAuth } from '../common/auth';
import { brandVoiceDropdown, supportedLanguagesDropdown } from '../common/props';

export const translateVideoAction = createAction({
	auth: heygenAuth,
	name: 'translate_video',
	classification: 'WRITE',
	displayName: 'Translate Video',
	description: 'Translate a video into 175+ languages with natural voice and lip-sync.',
	audience: 'both',
	aiMetadata: {
		description: 'Submits a video-translation job that dubs a source video into a target language with natural voice and lip-sync, optionally audio-only (no face modification). Use to localize an existing video given its URL (direct, Google Drive, or YouTube) and an output language. Processing is asynchronous and each call starts a new job (not idempotent); poll Retrieve Translated Video Status for the result.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'source',
			display: 'section',
			label: 'Video to translate',
			icon: 'file',
			props: ['videoUrl', 'speakerNum'],
		},
		{
			key: 'translation',
			display: 'section',
			label: 'Translation',
			icon: 'text',
			props: ['info', 'outputLanguage', 'title', 'brandVoiceId', 'translateAudioOnly'],
		},
	],
	props: {
		videoUrl: Property.ShortText({
			displayName: 'Video URL',
			required: true,
			description: 'Public link to a video file, or a Google Drive or YouTube link.',
			placeholder: 'https://example.com/video.mp4',
		}),
		speakerNum: Property.Number({
			displayName: 'Number of Speakers',
			required: false,
			description: 'How many people speak. Helps HeyGen tell the voices apart.',
		}),
		info: Property.MarkDown({
			value:
				'This step returns a Translation ID right away. Use Retrieve Translated Video Status to get the finished video.',
			variant: MarkdownVariant.INFO,
		}),
		outputLanguage: supportedLanguagesDropdown,
		title: Property.ShortText({
			displayName: 'Title',
			required: false,
			description: 'Name of the translated video in HeyGen.',
		}),
		brandVoiceId: brandVoiceDropdown,
		translateAudioOnly: Property.Checkbox({
			displayName: 'Translate Audio Only',
			required: false,
			defaultValue: false,
			description: 'Changes only the sound. Lip movements stay as they are.',
		}),
		callbackId: Property.ShortText({
			displayName: 'Callback ID',
			required: false,
			description: 'Your own reference. HeyGen sends it back with the result.',
			advanced: true,
		}),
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
			videoUrl,
			title,
			outputLanguage,
			translateAudioOnly,
			speakerNum,
			callbackId,
			brandVoiceId,
			callbackUrl,
		} = propsValue;

		const body: Record<string, unknown> = {
			video: { type: 'url', url: videoUrl },
			output_languages: [outputLanguage],
		};

		if (title) body['title'] = title;
		if (translateAudioOnly) body['translate_audio_only'] = translateAudioOnly;
		if (speakerNum) body['speaker_num'] = speakerNum;
		if (callbackId) body['callback_id'] = callbackId;
		if (brandVoiceId) body['brand_glossary_id'] = brandVoiceId;
		if (callbackUrl) body['callback_url'] = callbackUrl;

		const response = await heygenApiCall<{ data: { video_translation_ids: string[] } }>({
			apiKey: auth.secret_text,
			method: HttpMethod.POST,
			resourceUri: '/video-translations',
			body,
			apiVersion: 'v3',
		});

		return {
			...response,
			data: { ...response.data, video_translate_id: response.data.video_translation_ids[0] },
		};
	},
});
