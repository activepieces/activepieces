import { microsoftSharePointAuth } from '../auth';
import {
	createTrigger,
	TriggerStrategy,
	AppConnectionValueForAuthProperty,
} from '@activepieces/pieces-framework';
import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import { getGraphBaseUrl } from '../common/microsoft-cloud';
import { microsoftSharePointCommon } from '../common';
import { Client, PageCollection } from '@microsoft/microsoft-graph-client';
import { DriveItem } from '@microsoft/microsoft-graph-types';
import dayjs from 'dayjs';
import { newOrUpdatedFileOutputSchema } from '../output-schemas';

type Props = {
	siteId: string;
	driveId: string;
	folderId: string;
};

const polling: Polling<AppConnectionValueForAuthProperty<typeof microsoftSharePointAuth>, Props> = {
	strategy: DedupeStrategy.TIMEBASED,
	items: async ({ auth, propsValue, lastFetchEpochMS }) => {
		const { siteId, driveId, folderId } = propsValue;
		const isTestMode = lastFetchEpochMS === 0;

		const cloud = auth.props?.['cloud'] as string | undefined;
		const client = Client.initWithMiddleware({
			authProvider: {
				getAccessToken: () => Promise.resolve(auth.access_token),
			},
			baseUrl: getGraphBaseUrl(cloud),
		});

		const files = [];

		const endpoint =
			folderId !== 'root'
				? `/sites/${siteId}/drives/${driveId}/items/${folderId}/children`
				: `/sites/${siteId}/drives/${driveId}/items/root/children`;

		let response: PageCollection = await client
			.api(endpoint)
			.orderby('lastModifiedDateTime desc')
			.get();

		let stop = false;

		while (!stop && response.value.length > 0) {
			for (const item of response.value as DriveItem[]) {
				if (!item.file) continue;

				const modifiedMs = dayjs(item.lastModifiedDateTime).valueOf();

				if (isTestMode) {
					files.push(item);
					if (files.length >= 10) {
						stop = true;
					}
					continue;
				}

				if (modifiedMs < lastFetchEpochMS) {
					stop = true;
					break;
				}

				files.push(item);
			}

			if (stop || !response['@odata.nextLink']) break;

			response = await client.api(response['@odata.nextLink']).get();
		}

		files.sort((a, b) => {
			const aDate = dayjs(a.lastModifiedDateTime);
			const bDate = dayjs(b.lastModifiedDateTime);
			return bDate.diff(aDate);
		});

		return files.map((file) => ({
			epochMilliSeconds: dayjs(file.lastModifiedDateTime).valueOf(),
			data: file,
		}));
	},
};

export const newOrUpdatedFileTrigger = createTrigger({
	auth: microsoftSharePointAuth,
	name: 'new_or_updated_file',
	outputSchema: newOrUpdatedFileOutputSchema,
	classification: 'READ',
	displayName: 'New or Updated File',
	description: 'Triggers when a file is created or updated in a given folder.',
	aiMetadata: {
		description: 'Fires when a file is created or modified directly inside one monitored folder of a SharePoint drive, based on its last-modified time (polling). Each event represents a file that is new or whose contents/metadata changed; choose this over New File in Folder when edits to existing files should also trigger.',
	},
	props: {
		siteId: microsoftSharePointCommon.siteId,
		driveId: microsoftSharePointCommon.driveId,
		folderId: microsoftSharePointCommon.createFolderDropdown({
      displayName: 'Folder to Monitor',
      description: 'Pick "Root Folder" for the top level of the library.',
      required: true,
      includeRoot: true,
    }),
	},
	type: TriggerStrategy.POLLING,

	sampleData: {
		id: '01DRYVE_ID_GOES_HERE',
		name: 'Updated-Financials.xlsx',
		webUrl: 'https://contoso.sharepoint.com/Shared%20Documents/Updated-Financials.xlsx',
		size: 65432,
		createdDateTime: '2025-09-26T10:00:00Z',
		lastModifiedDateTime: '2025-09-26T14:34:00Z',
		file: {
			mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
		},
		parentReference: { id: 'PARENT_FOLDER_ID_HERE' },
	},
	async onEnable(context) {
		await pollingHelper.onEnable(polling, context);
	},
	async onDisable(context) {
		await pollingHelper.onDisable(polling, context);
	},
	async test(context) {
		return await pollingHelper.test(polling, context);
	},
	async run(context) {
		return await pollingHelper.poll(polling, context);
	},
});
