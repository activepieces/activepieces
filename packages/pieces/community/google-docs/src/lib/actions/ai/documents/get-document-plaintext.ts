import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { Property, createAction } from '@activepieces/pieces-framework';
import type { docs_v1 } from '../../../common/types';
import { getDocumentPlaintextActionOutputSchema } from '../../../output-schemas';

// Minimal prose projection: only top-level body paragraph text runs are
// flattened. Content inside tables, headers, footers, footnotes, and tabs is
// intentionally NOT included — keep the contract unambiguous for agents that
// just want the document prose. Use read_document for the full structural JSON.
function flattenBodyToPlainText(body: docs_v1.Schema$Body | undefined): string {
	const lines: string[] = [];
	for (const element of body?.content ?? []) {
		const paragraph = element.paragraph;
		if (!paragraph) continue;
		const text = (paragraph.elements ?? [])
			.map(paragraphElementText)
			.join('');
		lines.push(text);
	}
	return lines.join('').replace(/\n+$/, '');
}

function paragraphElementText(element: docs_v1.Schema$ParagraphElement): string {
	return (
		element.textRun?.content ??
		element.person?.personProperties?.name ??
		element.person?.personProperties?.email ??
		element.richLink?.richLinkProperties?.title ??
		element.richLink?.richLinkProperties?.uri ??
		element.dateElement?.dateElementProperties?.displayText ??
		''
	);
}

export const getDocumentPlaintextAction = createAction({
	auth: googleDocsAuth,
	name: 'get_document_plaintext',
	classification: 'READ',
	displayName: 'Get Document Plain Text',
	description: 'Get the plain text content of a Google Docs document.',
	audience: 'ai',
	aiMetadata: {
		description:
			'Returns just the body prose of a Google Docs document as a plain string, flattened from the document.get response. Pick this over Read Document when you only need the text to summarize/extract/classify and want to avoid the large nested structural JSON. Only top-level paragraph text is included, with smart chips (people, dates, file links) as their display text and pending suggestions left out — tables, headers, footers, footnotes, and tabs are omitted. Read-only and idempotent.',
		idempotent: true,
	},
	outputSchema: getDocumentPlaintextActionOutputSchema,
	props: {
		documentId: Property.ShortText({
			displayName: 'Document ID',
			description:
				"The ID of the document to read, found in its URL: 'https://docs.google.com/document/d/<documentId>/edit'. Obtain it from Search Documents or Find Document if you only have a name.",
			required: true,
		}),
	},
	async run(context) {
		const { docs } = await googleDocsClient.create({ auth: context.auth });

		try {
			const response = await docs.documents.get({
				documentId: context.propsValue.documentId,
				suggestionsViewMode: 'PREVIEW_WITHOUT_SUGGESTIONS',
			});

			const plainText = flattenBodyToPlainText(response.data.body);

			return {
				documentId: response.data.documentId ?? context.propsValue.documentId,
				title: response.data.title ?? '',
				plainText,
			};
		} catch (e) {
			const error = e as { code?: number; message?: string };
			if (error.code === 403) {
				throw new Error(
					'Permission denied reading the document. Ensure the connected account has access to this document.'
				);
			}
			if (error.code === 404) {
				throw new Error(
					`Document not found for ID '${context.propsValue.documentId}'. Verify the document ID.`
				);
			}
			throw e;
		}
	},
});
