import { googleDocsAuth } from '../auth';
import { googleDocsApi } from '../common/api';
import { googleDocsClient } from '../common/client';
import {
	createAction,
	DynamicPropsValue,
	Property,
} from '@activepieces/pieces-framework';
import { googleDocsProps } from '../common/props';
import { googleDocsUtils } from '../common/utils';
import type { drive_v3 } from '../common/types';
import { findDocumentActionOutputSchema } from '../output-schemas';

export const findDocumentAction = createAction({
	auth: googleDocsAuth,
	name: 'google-docs-find-document',
	classification: 'SEARCH',
	displayName: 'Find Document',
	description: 'Find a document by name, optionally creating it.',
	audience: 'human',
	aiMetadata: {
		description:
			'Searches Google Drive for a Google Docs document whose name contains the given text, optionally scoped to a folder. A document named exactly the given text wins; otherwise the most recently modified match is returned. Google matches only from the start of a word: "World" finds "Hello World" but not "HelloWorld". Use when an agent has a document name but not its ID and needs to resolve it. Idempotent only when used purely for lookup; enabling "Create a new document if not found" makes it create (and optionally move) a new document on each miss, which is a mutating side effect.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'search',
			display: 'section',
			label: 'Search',
			icon: 'filter',
			props: ['name', 'folderId'],
		},
		{
			key: 'notFound',
			display: 'section',
			label: 'If Not Found',
			icon: 'file',
			props: ['createIfNotFound', 'newDocumentProps'],
		},
	],
	props: {
		name: Property.ShortText({
			displayName: 'Document Name',
			description:
				"An exact name wins; otherwise the most recently modified document with a word that starts with this text. Google can't match text in the middle of a word: 'World' finds 'Hello World' but not 'HelloWorld'.",
			placeholder: 'Q3 report',
			required: true,
		}),
		folderId: googleDocsProps.folderId({ required: false }),
		createIfNotFound: Property.Checkbox({
			displayName: 'Create If Not Found',
			defaultValue: false,
			required: false,
		}),
		newDocumentProps: Property.DynamicProperties({
			auth: googleDocsAuth,
			displayName: 'New Document Properties',
			required: false,
			refreshers: ['createIfNotFound'],
			props: async ({ auth, createIfNotFound }): Promise<DynamicPropsValue> => {
				if (!auth) return {};
				if (!createIfNotFound) return {};

				const props: DynamicPropsValue = {};

				if (createIfNotFound) {
					props['content'] = Property.LongText({
						displayName: 'Document Content',
						placeholder: 'Agenda, decisions, action items',
						required: true,
					});
				}

				return props;
			},
		}),
	},
	outputSchema: findDocumentActionOutputSchema,
	async run(context) {
		const { name: documentName, folderId, createIfNotFound, newDocumentProps } = context.propsValue;
		const newDocumentContent = newDocumentProps?.['content'] as string;

		const { drive, docs } = await googleDocsClient.create({ auth: context.auth });

		const filters = [
			`mimeType='application/vnd.google-apps.document'`,
			'trashed=false',
			...(folderId ? [`'${googleDocsUtils.escapeDriveQueryLiteral(folderId)}' in parents`] : []),
		];

		const existingFile =
			(await findFirstDocument({ drive, query: [`name = '${googleDocsUtils.escapeDriveQueryLiteral(documentName)}'`, ...filters] })) ??
			(await findFirstDocument({ drive, query: [`name contains '${googleDocsUtils.escapeDriveQueryLiteral(documentName)}'`, ...filters] }));

		if (existingFile) {
			return { found: true, file: existingFile };
		}

		// Create a new document if not found
		if (!createIfNotFound) return { found: false, file: {} };

		//creating new Document
		const createdDoc = await docs.documents.create({ requestBody: { title: documentName } });
		const documentId = createdDoc.data.documentId;

		if (!documentId) throw new Error('Failed to create document');

		// Insert content into the new document
		if (newDocumentContent) {
			await googleDocsApi.writeOrTrash({
				auth: context.auth,
				documentId,
				write: () =>
					docs.documents.batchUpdate({
						documentId,
						requestBody: {
							requests: [{ insertText: { text: newDocumentContent, endOfSegmentLocation: {} } }],
						},
					}),
			});
		}

		// Move the document to the specified folder
		if (folderId) {
			const fileData = await drive.files.get({
				fileId: documentId,
				supportsAllDrives: true,
				fields: 'id, parents',
			});

			await drive.files.update({
				fileId: documentId,
				fields: 'id, name, parents',
				removeParents: fileData.data.parents?.join(','),
				addParents: folderId,
				supportsAllDrives: true,
			});
		}

		// Fetch document details
		const finalFile = await drive.files.get({
			fileId: documentId,
			supportsAllDrives: true,
			fields: '*',
		});

		return { found: false, file: finalFile.data };
	},
});

async function findFirstDocument({
	drive,
	query,
}: {
	drive: drive_v3.Drive;
	query: string[];
}): Promise<drive_v3.Schema$File | undefined> {
	const response = await drive.files.list({
		q: query.join(' and '),
		supportsAllDrives: true,
		fields: '*',
		pageSize: 1,
		orderBy: 'modifiedTime desc',
		includeItemsFromAllDrives: true,
		corpora: 'allDrives',
	});
	return response.data.files?.[0];
}
