import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { Property, createAction } from '@activepieces/pieces-framework';
import type { docs_v1 } from '../../../common/types';
import { updateDocumentStyleActionOutputSchema } from '../../../output-schemas';

export const updateDocumentStyleAction = createAction({
	auth: googleDocsAuth,
	name: 'update_document_style',
	classification: 'WRITE',
	displayName: 'Update Document Style',
	description: 'Update the page margins or other document-level style properties of a Google Docs document.',
	audience: 'ai',
	aiMetadata: {
		description:
			'Updates document-level style properties such as page margins. Only the properties you provide are changed — leave any margin empty to leave it unchanged. Setting a margin also clears that margin on any section that has its own, so every section then uses the document margin. Only one tab is changed: the first tab, or the tab given in Tab ID (the t.… value in the document URL). Re-applying the same values leaves the document in the same state, so it is idempotent. Use this to set consistent page margins before exporting or sharing a document.',
		idempotent: true,
	},
	outputSchema: updateDocumentStyleActionOutputSchema,
	props: {
		documentId: Property.ShortText({
			displayName: 'Document ID',
			description: 'The ID of the document whose style to update.',
			required: true,
		}),
		tabId: Property.ShortText({
			displayName: 'Tab ID',
			description: 'The ID of the tab whose style to update (the t.… value in the document URL). Leave empty for the first tab; other tabs are left unchanged.',
			required: false,
		}),
		marginTopPt: Property.Number({
			displayName: 'Top Margin (pt)',
			description: 'Top page margin in points. Leave empty to keep the current value.',
			required: false,
		}),
		marginBottomPt: Property.Number({
			displayName: 'Bottom Margin (pt)',
			description: 'Bottom page margin in points. Leave empty to keep the current value.',
			required: false,
		}),
		marginLeftPt: Property.Number({
			displayName: 'Left Margin (pt)',
			description: 'Left page margin in points. Leave empty to keep the current value.',
			required: false,
		}),
		marginRightPt: Property.Number({
			displayName: 'Right Margin (pt)',
			description: 'Right page margin in points. Leave empty to keep the current value.',
			required: false,
		}),
	},
	async run(context) {
		const { documentId, marginTopPt, marginBottomPt, marginLeftPt, marginRightPt } = context.propsValue;
		const tabId = context.propsValue.tabId || undefined;

		const documentStyle: docs_v1.Schema$DocumentStyle = {};
		const fieldPaths: string[] = [];

		if (marginTopPt !== undefined && marginTopPt !== null) {
			documentStyle.marginTop = { magnitude: marginTopPt, unit: 'PT' };
			fieldPaths.push('marginTop');
		}
		if (marginBottomPt !== undefined && marginBottomPt !== null) {
			documentStyle.marginBottom = { magnitude: marginBottomPt, unit: 'PT' };
			fieldPaths.push('marginBottom');
		}
		if (marginLeftPt !== undefined && marginLeftPt !== null) {
			documentStyle.marginLeft = { magnitude: marginLeftPt, unit: 'PT' };
			fieldPaths.push('marginLeft');
		}
		if (marginRightPt !== undefined && marginRightPt !== null) {
			documentStyle.marginRight = { magnitude: marginRightPt, unit: 'PT' };
			fieldPaths.push('marginRight');
		}

		if (fieldPaths.length === 0) {
			throw new Error('At least one style property must be provided.');
		}

		const request: docs_v1.Schema$Request = {
			updateDocumentStyle: {
				documentStyle,
				fields: fieldPaths.join(','),
				tabId,
			},
		};

		const { docs } = await googleDocsClient.create({ auth: context.auth });

		try {
			await docs.documents.batchUpdate({
				documentId,
				requestBody: { requests: [request] },
			});
			return { success: true, documentId, updatedFields: fieldPaths };
		} catch (error) {
			throw new Error(googleDocsUtils.formatError({ error, action: 'update the style of' }));
		}
	},
});
