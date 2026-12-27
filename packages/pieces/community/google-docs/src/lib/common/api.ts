import { HttpMethod } from '@activepieces/pieces-common';
import { googleDocsClient } from './client';
import type { docs_v1, GoogleDocsCreatedDocument } from './types';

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

export const googleDocsApi = { createDocument, writeToDocument };
