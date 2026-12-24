import { TriggerStrategy, createTrigger } from '@activepieces/pieces-framework';
import { microsoftOutlookAuth } from '../common/auth';
import { outlookCommon } from '../common/client';
import { mailPoll } from '../common/mail-poll';
import { mailFolderIdDropdown } from '../common/props';
import { newEmailTriggerOutputSchema } from '../output-schemas';

const MAX_MESSAGES_PER_POLL = 100;
const TEST_SAMPLE_SIZE = 5;
const TEST_MAX_MESSAGES = 100;

export const newEmailInFolderTrigger = createTrigger({
	auth: microsoftOutlookAuth,
	name: 'newEmailInFolder',
	classification: 'READ',
	displayName: 'New Email in Folder',
	description: 'Triggers when a new email lands in the folder you pick.',
	aiMetadata: {
		description: 'Fires when a new message appears in the chosen Outlook mail folder. Each fire represents one new email added to that folder.',
	},
	outputSchema: newEmailTriggerOutputSchema,
	props: {
		folderId: mailFolderIdDropdown({
			displayName: 'Folder',
			description: 'New emails in this folder start the flow.',
			required: true,
		}),
	},
	sampleData: {},
	type: TriggerStrategy.POLLING,
	async onEnable(context) {
		await mailPoll.startCursor({ store: context.store, isRepublish: context.isRepublish });
	},
	async onDisable() {
		return;
	},
	async test(context) {
		return mailPoll.sampleMessages({
			client: outlookCommon.createClient(context.auth),
			url: `${outlookCommon.mailboxPrefix(context.auth)}/mailFolders/${context.propsValue.folderId}/messages`,
			timeField: 'createdDateTime',
			matches: () => true,
			sampleSize: TEST_SAMPLE_SIZE,
			maxMessages: TEST_MAX_MESSAGES,
		});
	},
	async run(context) {
		const cursor = await mailPoll.readCursor(context.store);
		const result = await mailPoll.fetchNewMessages({
			client: outlookCommon.createClient(context.auth),
			url: `${outlookCommon.mailboxPrefix(context.auth)}/mailFolders/${context.propsValue.folderId}/messages`,
			timeField: 'createdDateTime',
			cursor,
			maxMessages: MAX_MESSAGES_PER_POLL,
		});
		await mailPoll.saveCursor({ store: context.store, cursor: result.cursor });
		return result.messages;
	},
});
