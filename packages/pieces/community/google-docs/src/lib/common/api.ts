import { HttpMethod } from '@activepieces/pieces-common';
import { googleDocsClient } from './client';
import type { docs_v1, GoogleDocsAuthValue, GoogleDocsCreatedDocument } from './types';

async function createDocument({ accessToken, title }: { accessToken: string; title: string }): Promise<GoogleDocsCreatedDocument> {
	return await googleDocsClient.request<GoogleDocsCreatedDocument>({
		accessToken,
		method: HttpMethod.POST,
		path: '/documents',
		body: {
			title: title,
		},
	});
}

async function writeToDocument({
	accessToken,
	documentId,
	text,
}: {
	accessToken: string;
	documentId: string;
	text: string;
}): Promise<docs_v1.Schema$BatchUpdateDocumentResponse> {
	return await googleDocsClient.request<docs_v1.Schema$BatchUpdateDocumentResponse>({
		accessToken,
		method: HttpMethod.POST,
		path: `/documents/${documentId}:batchUpdate`,
		body: {
			requests: [
				{
					insertText: {
						text,
						endOfSegmentLocation: {},
					},
				},
			],
		},
	});
}

async function writeOrTrash<T>({
	auth,
	documentId,
	write,
}: {
	auth: GoogleDocsAuthValue;
	documentId: string;
	write: () => Promise<T>;
}): Promise<T> {
	try {
		return await write();
	} catch (error) {
		const { drive } = await googleDocsClient.create({ auth });
		const trashError = await drive.files
			.update({ fileId: documentId, supportsAllDrives: true, requestBody: { trashed: true } })
			.then(
				() => undefined,
				(cleanupError: unknown) => cleanupError,
			);
		if (trashError === undefined) {
			throw error;
		}
		throw new Error(
			`${errorMessage(error)} The new document ${documentId} could not be moved to the trash (${errorMessage(trashError)}). Delete it by hand.`,
			{ cause: error },
		);
	}
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export const googleDocsApi = { createDocument, writeToDocument, writeOrTrash };
