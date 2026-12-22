import {
	TriggerStrategy,
	createTrigger,
	Property,
} from '@activepieces/pieces-framework';
import { Message } from '@microsoft/microsoft-graph-types';
import { microsoftOutlookAuth } from '../common/auth';
import { outlookCommon } from '../common/client';
import { mailPoll } from '../common/mail-poll';
import { newEmailTriggerOutputSchema } from '../output-schemas';

const MAX_MESSAGES_PER_POLL = 100;
const TEST_SAMPLE_SIZE = 5;
const TEST_MAX_MESSAGES = 100;

export const newEmailTrigger = createTrigger({
	auth: microsoftOutlookAuth,
	name: 'newEmail',
	classification: 'READ',
	displayName: 'New Email',
	description: 'Triggers when a new email arrives in your Inbox.',
	aiMetadata: {
		description: 'Fires when a new message arrives in the mailbox Inbox, optionally narrowed to a specific sender and/or recipient address. Each fire represents one newly received email.',
	},
	outputSchema: newEmailTriggerOutputSchema,
	propertyGroups: [
		{
			key: 'filters',
			display: 'section',
			label: 'Filters',
			icon: 'filter',
			props: ['sender', 'recipient'],
		},
	],
	props: {
		sender: Property.ShortText({
			displayName: 'From',
			description: 'Only emails sent from this address.',
			placeholder: 'sender@example.com',
			required: false,
		}),
		recipient: Property.ShortText({
			displayName: 'To',
			description: 'Only emails sent to this address.',
			placeholder: 'you@example.com',
			required: false,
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
		const { sender, recipient } = context.propsValue;
		return mailPoll.sampleMessages({
			client: outlookCommon.createClient(context.auth),
			url: `${outlookCommon.mailboxPrefix(context.auth)}/mailFolders/inbox/messages`,
			timeField: 'receivedDateTime',
			matches: (message) => messageMatchesFilters({ message, sender, recipient }),
			sampleSize: TEST_SAMPLE_SIZE,
			maxMessages: TEST_MAX_MESSAGES,
		});
	},
	async run(context) {
		const { sender, recipient } = context.propsValue;
		const cursor = await mailPoll.readCursor(context.store);
		const result = await mailPoll.fetchNewMessages({
			client: outlookCommon.createClient(context.auth),
			url: `${outlookCommon.mailboxPrefix(context.auth)}/mailFolders/inbox/messages`,
			timeField: 'receivedDateTime',
			cursor,
			maxMessages: MAX_MESSAGES_PER_POLL,
		});
		await mailPoll.saveCursor({ store: context.store, cursor: result.cursor });
		return result.messages.filter((message) =>
			messageMatchesFilters({ message, sender, recipient }),
		);
	},
});

function normalizeAddress(address: string | null | undefined): string {
	return (address ?? '').trim().toLowerCase();
}

function messageMatchesFilters({
	message,
	sender,
	recipient,
}: {
	message: Message;
	sender?: string;
	recipient?: string;
}): boolean {
	const wantedSender = normalizeAddress(sender);
	if (wantedSender && normalizeAddress(message.from?.emailAddress?.address) !== wantedSender) {
		return false;
	}
	const wantedRecipient = normalizeAddress(recipient);
	if (
		wantedRecipient &&
		!(message.toRecipients ?? []).some(
			(item) => normalizeAddress(item.emailAddress?.address) === wantedRecipient,
		)
	) {
		return false;
	}
	return true;
}
