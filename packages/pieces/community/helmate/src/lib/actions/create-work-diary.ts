import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { helmateAuth } from '../common/auth';
import { helmateRequest } from '../common/client';

export const createWorkDiary = createAction({
	auth: helmateAuth,
	name: 'create_work_diary',
	displayName: 'Create Work Diary',
	description: 'Creates a work diary entry on a Helmate project.',
	props: {
		projectId: Property.ShortText({
			displayName: 'Project ID',
			required: true,
		}),
		notes: Property.LongText({
			displayName: 'Notes',
			required: false,
		}),
		date: Property.ShortText({
			displayName: 'Date',
			description: 'YYYY-MM-DD',
			required: false,
		}),
		location: Property.ShortText({
			displayName: 'Location',
			required: false,
		}),
		weather: Property.ShortText({
			displayName: 'Weather',
			required: false,
		}),
		workers: Property.ShortText({
			displayName: 'Workers',
			required: false,
		}),
	},
	async run(context) {
		const { projectId, notes, date, location, weather, workers } = context.propsValue;
		return helmateRequest({
			apiKey: context.auth,
			method: HttpMethod.POST,
			path: `/api/v1/projects/${projectId}/work-diaries`,
			body: {
				...(notes ? { notes } : {}),
				...(date ? { date } : {}),
				...(location ? { location } : {}),
				...(weather ? { weather } : {}),
				...(workers ? { workers } : {}),
			},
		});
	},
});
