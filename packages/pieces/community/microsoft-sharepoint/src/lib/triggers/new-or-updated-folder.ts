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
import { newOrUpdatedFolderOutputSchema } from '../output-schemas';

type Props = {
	siteId: string;
	driveId: string;
	parentFolderId: string;
};

const polling: Polling<AppConnectionValueForAuthProperty<typeof microsoftSharePointAuth>, Props> = {
	strategy: DedupeStrategy.TIMEBASED,
	items: async ({ auth, propsValue, lastFetchEpochMS }) => {
		const { siteId, driveId, parentFolderId } = propsValue;
		const isTestMode = lastFetchEpochMS === 0;

		const cloud = auth.props?.['cloud'] as string | undefined;
		const client = Client.initWithMiddleware({
			authProvider: {
				getAccessToken: () => Promise.resolve(auth.access_token),
			},
			baseUrl: getGraphBaseUrl(cloud),
		});

		const folders = [];

		const endpoint =
			parentFolderId !== 'root'
				? `/sites/${siteId}/drives/${driveId}/items/${parentFolderId}/children`
				: `/sites/${siteId}/drives/${driveId}/items/root/children`;

		let response: PageCollection = await client
			.api(endpoint)
			.orderby('lastModifiedDateTime desc')
			.get();

		let stop = false;

		while (!stop && response.value.length > 0) {
			for (const item of response.value as DriveItem[]) {
				if (!item.folder) continue;

				const modifiedMs = dayjs(item.lastModifiedDateTime).valueOf();

				if (isTestMode) {
					folders.push(item);
					if (folders.length >= 10) {
						stop = true;
					}
					continue;
				}

				if (modifiedMs < lastFetchEpochMS) {
					stop = true;
					break;
				}

				folders.push(item);
			}

			if (stop || !response['@odata.nextLink']) break;

			response = await client.api(response['@odata.nextLink']).get();
		}

		folders.sort((a, b) => {
			const aDate = dayjs(a.lastModifiedDateTime);
			const bDate = dayjs(b.lastModifiedDateTime);
			return bDate.diff(aDate);
		});

		return folders.map((folder) => ({
			epochMilliSeconds: dayjs(folder.lastModifiedDateTime).valueOf(),
			data: folder,
		}));
	},
};

export const newOrUpdatedFolderTrigger = createTrigger({
	auth: microsoftSharePointAuth,
	name: 'new_or_updated_folder',
	outputSchema: newOrUpdatedFolderOutputSchema,
	classification: 'READ',
	displayName: 'New or Updated Folder',
	description: 'Triggers when a subfolder is created or renamed.',
	aiMetadata: {
		description: 'Fires when a subfolder is created or modified (such as a rename) directly inside one monitored parent folder of a SharePoint drive, based on its last-modified time (polling). Each event represents one new or changed folder.',
	},
	props: {
		siteId: microsoftSharePointCommon.siteId,
		driveId: microsoftSharePointCommon.driveId,
		parentFolderId: microsoftSharePointCommon.createFolderDropdown({
      displayName: 'Parent Folder',
      description: 'Pick "Root Folder" for the top level of the library.',
      required: true,
      includeRoot: true,
    }),
	},
	type: TriggerStrategy.POLLING,

	sampleData: {
		id: '01DRYVE_FOLDER_ID_GOES_HERE',
		name: 'Project Alpha',
		webUrl: 'https://contoso.sharepoint.com/Shared%20Documents/Project%20Alpha',
		size: 0,
		createdDateTime: '2025-09-26T14:50:00Z',
		lastModifiedDateTime: '2025-09-26T14:50:00Z',
		folder: {
			childCount: 0,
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
