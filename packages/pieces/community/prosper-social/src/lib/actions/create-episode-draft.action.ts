import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { ProsperItem, prosperRequest, withoutEmpty } from '../common/client';

export const createEpisodeDraftAction = createAction({
	auth: prosperSocialAuth,
	name: 'create_episode_draft',
	classification: 'WRITE',
	displayName: 'Create Episode Draft',
	description: 'Creates a podcast episode draft from a public audio or video file link. Review and publish it in Prosper Social.',
	audience: 'both',
	aiMetadata: {
		description:
			'Creates an unpublished podcast episode draft in Prosper Social from a public https file link (MP3, M4A, MP4, MOV or WebM, 800 MB max); the file is copied and hosted by Prosper Social. Each call creates a new draft, so retries duplicate.',
		idempotent: false,
	},
	props: {
		title: Property.ShortText({
			displayName: 'Title',
			description: 'Title of the episode.',
			required: true,
		}),
		fileUrl: Property.ShortText({
			displayName: 'File URL',
			description: 'Public https link to the audio (MP3, M4A) or video (MP4, MOV, WebM) file, 800 MB max.',
			required: true,
		}),
		description: Property.LongText({
			displayName: 'Description',
			description: 'Short description of the episode.',
			required: false,
		}),
		episodeNumber: Property.Number({
			displayName: 'Episode Number',
			description: 'Number of the episode in its season.',
			required: false,
		}),
		seasonNumber: Property.Number({
			displayName: 'Season Number',
			description: 'Season of the episode.',
			required: false,
		}),
		show: Property.ShortText({
			displayName: 'Show',
			description: 'Only needed if you have several shows: the show slug, as in prosper-social.com/podcasts/chaine/<slug>.',
			required: false,
		}),
	},
	async run(context) {
		const p = context.propsValue;
		const response = await prosperRequest<ProsperItem<Record<string, unknown>>>({
			auth: context.auth,
			method: HttpMethod.POST,
			path: '/episodes',
			body: withoutEmpty({
				titre: p.title,
				fichier_url: p.fileUrl,
				description: p.description,
				numero: p.episodeNumber,
				saison: p.seasonNumber,
				chaine: p.show,
			}),
		});
		return response.data;
	},
});
