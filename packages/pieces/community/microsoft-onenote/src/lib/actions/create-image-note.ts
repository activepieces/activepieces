import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { microsoftOneNoteAuth } from '../auth';
import { microsoftOneNoteClient } from '../common/client';
import { microsoftOneNoteProps } from '../common/props';
import type { OnenotePage } from '../common/types';
import { createImageNoteOutputSchema } from '../output-schemas';

export const createImageNoteAction = createAction({
	auth: microsoftOneNoteAuth,
	name: 'create_image_note',
	outputSchema: createImageNoteOutputSchema,
	classification: 'WRITE',
	displayName: 'Create Image Note',
	description: 'Creates a page with an image from a public link.',
	audience: 'human',
	aiMetadata: { description: 'Creates a new OneNote page in a section with an embedded image referenced by a publicly accessible image URL, plus an optional title and description. Choose this over Create Page when the note is primarily an image; the image URL must be reachable by Microsoft Graph. Not idempotent: each call creates a new page.', idempotent: false },
	propertyGroups: [
		{ key: 'location', display: 'section', label: 'Location', icon: 'location', props: ['notebook_id', 'section_id'] },
		{ key: 'page', display: 'section', label: 'Page', icon: 'text', props: ['title', 'description'] },
		{ key: 'image', display: 'section', label: 'Image', icon: 'file', props: ['image_info', 'image_url', 'image_width', 'image_alt_text'] },
	],
	props: {
		notebook_id: microsoftOneNoteProps.notebookId({
			required: true,
			description: 'The notebook to create the image note in.',
		}),
		section_id: microsoftOneNoteProps.sectionId({
			required: true,
			description: 'The section to create the image note in.',
		}),
		title: Property.ShortText({
			displayName: 'Title',
			description: 'The page title, also shown as a heading at the top.',
			required: true,
		}),
		image_info: Property.MarkDown({
			value: 'Microsoft downloads the image from this link, so it must be public.',
			variant: MarkdownVariant.INFO,
		}),
		image_url: Property.ShortText({
			displayName: 'Image URL',
			description: 'A direct link to the image file, not a web page.',
			placeholder: 'https://example.com/photo.png',
			required: true,
		}),
		image_width: Property.Number({
			displayName: 'Image Width',
			description: 'Width in pixels. Empty keeps the image at its own size.',
			required: false,
			defaultValue: 300,
			width: 'half',
		}),
		image_alt_text: Property.ShortText({
			displayName: 'Alt Text',
			description: 'Read by screen readers and shown if the image fails to load.',
			required: false,
			defaultValue: 'Embedded image',
			width: 'half',
		}),
		description: Property.LongText({
			displayName: 'Caption',
			description: 'A paragraph shown above the image.',
			required: false,
		}),
	},
	async run(context) {
		const { auth, propsValue } = context;
		const { section_id, title, image_url, image_width, image_alt_text, description } = propsValue;

		const client = microsoftOneNoteClient.create({ auth });

		const imageTag = image_width
			? `<img src="${image_url}" alt="${image_alt_text || 'Embedded image'}" width="${image_width}" />`
			: `<img src="${image_url}" alt="${image_alt_text || 'Embedded image'}" />`;

		const htmlContent = `<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
	<title>${title}</title>
</head>
<body>
	<h1>${title}</h1>
	${description ? `<p>${description}</p>` : ''}
	${imageTag}
</body>
</html>`;

		try {
			const response: OnenotePage = await client
				.api(`/me/onenote/sections/${section_id}/pages`)
				.header('Content-Type', 'application/xhtml+xml')
				.post(htmlContent);

			return {
				id: response.id,
				title: response.title,
				createdDateTime: response.createdDateTime,
				lastModifiedDateTime: response.lastModifiedDateTime,
				contentUrl: response.contentUrl,
				createdByAppId: response.createdByAppId,
				imageUrl: image_url,
				imageWidth: image_width,
				imageAltText: image_alt_text,
				links: response.links,
				self: response.self,
			};
		} catch (error) {
			throw new Error(`Failed to create image note: ${(error instanceof Error && error.message) || 'Unknown error'}`);
		}
	},
});
