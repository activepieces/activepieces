import { googleDocsAuth } from '../../../auth';
import { googleDocsClient } from '../../../common/client';
import { googleDocsUtils } from '../../../common/utils';
import { templateFill } from '../../../common/template-fill';
import { Property, createAction } from '@activepieces/pieces-framework';
import type { docs_v1 } from '../../../common/types';
import { replaceBodyWithMarkdownActionOutputSchema } from '../../../output-schemas';

export const replaceBodyWithMarkdownAction = createAction({
  auth: googleDocsAuth,
  name: 'replace_body_with_markdown',
  classification: 'DESTRUCTIVE',
  displayName: 'Replace Body with Markdown',
  description: 'Replace the entire body of a Google Docs document with Markdown content',
  audience: 'ai',
  aiMetadata: {
    description:
      'Clears the entire body of an existing Google Docs document and repopulates it from Markdown text, converting headings (#, ##, ###), bullet lists (-, *, +; indent sub-items to nest them), and paragraphs into native Google Docs formatting. Use when an agent wants to overwrite a document wholesale with freshly generated Markdown (the format LLMs produce natively) in one call. Inline styling such as bold/italic is inserted as plain text. Not supported when the body contains a table or table of contents — the action errors clearly instead of partially failing. Only one tab is changed: the first tab, or the tab given in Tab ID (the t.… value in the document URL). Destructive and not idempotent: the previous body content is deleted.',
    idempotent: false,
  },
  outputSchema: replaceBodyWithMarkdownActionOutputSchema,
  props: {
    documentId: Property.ShortText({
      displayName: 'Document ID',
      description: 'The ID of the document to overwrite.',
      required: true,
    }),
    tabId: Property.ShortText({
      displayName: 'Tab ID',
      description: 'The ID of the tab to overwrite (the t.… value in the document URL). Leave empty for the first tab; other tabs are left unchanged.',
      required: false,
    }),
    markdown: Property.LongText({
      displayName: 'Markdown Content',
      description: 'Markdown text. Supports headings (#/##/###), bullet lists (-/*/+), and paragraphs.',
      required: true,
    }),
  },
  async run(context) {
    const { documentId, markdown } = context.propsValue;
    const tabId = context.propsValue.tabId || undefined;
    const { docs } = await googleDocsClient.create({ auth: context.auth });

    let bodyEnd: number;
    let hasStructuralElement = false;
    try {
      const response = await docs.documents.get({ documentId, includeTabsContent: !!tabId });
      const tab = tabId ? templateFill.listTabs(response.data).find((candidate) => candidate.tabId === tabId) : undefined;
      if (tabId && !tab) {
        throw new Error(`Tab "${tabId}" was not found in the document.`);
      }
      const content = (tab ? tab.documentTab.body : response.data.body)?.content ?? [];
      const lastElement = content[content.length - 1];
      bodyEnd = lastElement?.endIndex ?? 1;
      // A single deleteContentRange cannot remove a table or table of contents
      // that the range crosses, so a wholesale body replace is unsupported then.
      hasStructuralElement = content.some((element) => element.table || element.tableOfContents);
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'read' }));
    }

    if (hasStructuralElement) {
      throw new Error(
        'Cannot replace the body wholesale because it contains a table or table of contents, which deleteContentRange cannot remove. Remove those elements first, or edit the document with the targeted table/section atomics.'
      );
    }

    const requests: docs_v1.Schema$Request[] = [];
    // The body always ends in an undeletable trailing newline, so the deletable
    // range is [1, bodyEnd-1); only delete when there is real content to remove.
    if (bodyEnd > 2) {
      requests.push({ deleteContentRange: { range: { startIndex: 1, endIndex: bodyEnd - 1, tabId } } });
    }
    requests.push(...googleDocsUtils.markdownToBatchRequests({ markdown, tabId }));

    try {
      await docs.documents.batchUpdate({ documentId, requestBody: { requests } });
    } catch (error) {
      throw new Error(googleDocsUtils.formatError({ error, action: 'replace the body of' }));
    }

    return {
      success: true,
      documentId,
      url: `https://docs.google.com/document/d/${documentId}/edit`,
    };
  },
});
