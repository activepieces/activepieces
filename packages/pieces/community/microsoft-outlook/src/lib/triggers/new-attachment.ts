import { Client, PageCollection, ResponseType } from '@microsoft/microsoft-graph-client';
import { Message, FileAttachment } from '@microsoft/microsoft-graph-types';

import {
	FilesService,
	TriggerStrategy,
	createTrigger,
	isNil,
	Property,
	tryCatch,
} from '@activepieces/pieces-framework';

import { outlookAtomicCommon } from '../common/atomic-common';
import { microsoftOutlookAuth } from '../common/auth';
import { outlookCommon } from '../common/client';
import { mailPoll } from '../common/mail-poll';
import { mailFolderIdDropdown } from '../common/props';
import { newAttachmentTriggerOutputSchema } from '../output-schemas';

const MESSAGE_FIELDS = 'id,subject,from,sender,receivedDateTime,parentFolderId';
const TEST_SAMPLE_SIZE = 5;
const TEST_MAX_MESSAGES = 100;
const MAX_MESSAGES_PER_POLL = 25;
const FILE_SIZE_ERROR_NAME = 'FileSizeError';

export const newAttachmentTrigger = createTrigger({
	auth: microsoftOutlookAuth,
	name: 'newAttachment',
	classification: 'READ',
	displayName: 'New Attachment',
	description: 'Triggers once for each attachment on a new email.',
	aiMetadata: {
		description:
			'Fires once per attachment when a new email carrying one or more file attachments arrives, optionally scoped to a folder, sender, attachment-name, or file-extension filter. Each fire represents a single attachment from a newly received message.',
	},
	outputSchema: newAttachmentTriggerOutputSchema,
	propertyGroups: [
		{
			key: 'folder',
			display: 'section',
			label: 'Folder to Watch',
			icon: 'inbox',
			props: ['folderId'],
		},
		{
			key: 'filters',
			display: 'section',
			label: 'Filters',
			icon: 'filter',
			props: ['sender', 'attachmentNameFilter', 'fileExtension'],
		},
	],
	props: {
		folderId: mailFolderIdDropdown({
			displayName: 'Folder',
			description: 'Leave empty to watch the whole mailbox, including sent mail.',
			required: false,
		}),
		sender: Property.ShortText({
			displayName: 'From',
			description: 'Only emails whose sender address contains this text.',
			placeholder: 'sender@example.com',
			required: false,
		}),
		attachmentNameFilter: Property.ShortText({
			displayName: 'Attachment Name',
			description: 'Only attachments whose file name contains this text.',
			placeholder: 'invoice',
			required: false,
			width: 'half',
		}),
		fileExtension: Property.ShortText({
			displayName: 'File Extension',
			description:
				'Only attachments with this extension. Separate several with commas, e.g. pdf, docx.',
			placeholder: 'pdf',
			required: false,
			width: 'half',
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
		const { folderId, ...filters } = context.propsValue;
		const client = outlookCommon.createClient(context.auth);
		const mailboxPrefix = outlookCommon.mailboxPrefix(context.auth);
		const baseUrl = folderId
			? `${mailboxPrefix}/mailFolders/${folderId}/messages`
			: `${mailboxPrefix}/messages`;

		const response: PageCollection = await client
			.api(`${baseUrl}?$filter=receivedDateTime ge 1900-01-01T00:00:00Z and hasAttachments eq true`)
			.select(MESSAGE_FIELDS)
			.orderby('receivedDateTime desc')
			.top(TEST_MAX_MESSAGES)
			.get();

		const attachments = await enrichAttachments({
			client,
			mailboxPrefix,
			messages: response.value,
			files: context.files,
			filters,
			limit: TEST_SAMPLE_SIZE,
		});
		return attachments;
	},
	async run(context) {
		const cursor = await mailPoll.readCursor(context.store);
		const { folderId, ...filters } = context.propsValue;
		const client = outlookCommon.createClient(context.auth);
		const mailboxPrefix = outlookCommon.mailboxPrefix(context.auth);
		const baseUrl = folderId
			? `${mailboxPrefix}/mailFolders/${folderId}/messages`
			: `${mailboxPrefix}/messages`;

		const result = await mailPoll.fetchNewMessages({
			client,
			url: baseUrl,
			timeField: 'receivedDateTime',
			extraFilter: 'hasAttachments eq true',
			select: MESSAGE_FIELDS,
			cursor,
			maxMessages: MAX_MESSAGES_PER_POLL,
		});

		const attachments = await enrichAttachments({
			client,
			mailboxPrefix,
			messages: result.messages,
			files: context.files,
			filters,
		});

		await mailPoll.saveCursor({ store: context.store, cursor: result.cursor });
		return attachments;
	},
});

export function messageMatchesSender({
	message,
	sender,
}: {
	message: Message;
	sender?: string;
}): boolean {
	const wanted = sender?.trim().toLowerCase();
	if (!wanted) {
		return true;
	}
	return [message.from?.emailAddress?.address, message.sender?.emailAddress?.address].some(
		(address) => !isNil(address) && address.toLowerCase().includes(wanted),
	);
}

export function attachmentMatchesFilters({
	name,
	filters,
}: {
	name: string | null | undefined;
	filters: AttachmentFilters;
}): boolean {
	const lowerName = name?.toLowerCase();
	const nameFilter = filters.attachmentNameFilter?.trim().toLowerCase();
	if (nameFilter && !lowerName?.includes(nameFilter)) {
		return false;
	}
	const extensions = parseExtensions(filters.fileExtension);
	if (
		extensions.length > 0 &&
		!extensions.some((extension) => lowerName?.endsWith(`.${extension}`))
	) {
		return false;
	}
	return true;
}

function parseExtensions(fileExtension?: string): string[] {
	return (fileExtension ?? '')
		.split(',')
		.map((extension) => extension.trim().toLowerCase().replace(/^\./, ''))
		.filter((extension) => extension.length > 0);
}

async function downloadAttachment({
	client,
	mailboxPrefix,
	messageId,
	attachmentId,
}: {
	client: Client;
	mailboxPrefix: string;
	messageId: string;
	attachmentId: string;
}): Promise<Buffer> {
	const messagePath = `${mailboxPrefix}/messages/${outlookAtomicCommon.encodeGraphId(messageId)}`;
	const bytes = await client
		.api(`${messagePath}/attachments/${outlookAtomicCommon.encodeGraphId(attachmentId)}/$value`)
		.responseType(ResponseType.ARRAYBUFFER)
		.get();
	return Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
}

async function enrichAttachments({
	client,
	mailboxPrefix,
	messages,
	files,
	filters,
	limit,
}: {
	client: Client;
	mailboxPrefix: string;
	messages: Message[];
	files: FilesService;
	filters: AttachmentFilters;
	limit?: number;
}): Promise<Record<string, any>[]> {
	const attachments: Record<string, any>[] = [];

	for (const message of messages) {
		if (!messageMatchesSender({ message, sender: filters.sender })) {
			continue;
		}

		const attachmentResponse: PageCollection = await client
			.api(`${mailboxPrefix}/messages/${message.id}/attachments`)
			.get();

		for (const attachment of attachmentResponse.value as (FileAttachment & {
			'@odata.type'?: string;
		})[]) {
			const { contentBytes, ...rest } = attachment;

			if (!attachmentMatchesFilters({ name: attachment.name, filters })) {
				continue;
			}

			if (!attachment.name || attachment['@odata.type'] !== '#microsoft.graph.fileAttachment') {
				continue;
			}

			const data = contentBytes
				? Buffer.from(contentBytes, 'base64')
				: await downloadAttachment({
						client,
						mailboxPrefix,
						messageId: message.id!,
						attachmentId: attachment.id!,
				  });

			const fileName = attachment.name;
			const { data: file, error: fileError } = await tryCatch(() =>
				files.write({ fileName, data }),
			);
			if (!isNil(fileError) && fileError.name !== FILE_SIZE_ERROR_NAME) {
				throw fileError;
			}

			attachments.push({
				file,
				...(isNil(fileError) ? {} : { fileError: fileError.message }),
				messageId: message.id!,
				messageSubject: message.subject,
				messageSender: message.sender,
				messageReceivedDateTime: message.receivedDateTime,
				parentFolderId: message.parentFolderId,
				...rest,
			});

			if (!isNil(limit) && attachments.length >= limit) {
				return attachments;
			}
		}
	}
	return attachments;
}

type AttachmentFilters = {
	sender?: string;
	attachmentNameFilter?: string;
	fileExtension?: string;
};
