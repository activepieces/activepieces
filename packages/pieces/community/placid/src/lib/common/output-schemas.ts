import { OutputSchema } from '@activepieces/pieces-framework';

type Fields = OutputSchema['fields'];

const renderFields = ({ urlKey, urlLabel, extra }: { urlKey: string; urlLabel: string; extra: Fields }): Fields => [
	{ key: 'id', label: 'ID' },
	{ key: 'type', label: 'Type', description: 'image, pdf or video.' },
	{ key: 'status', label: 'Status', description: 'queued, finished or error.' },
	{ key: urlKey, label: urlLabel, format: 'url', description: 'Empty until status is finished.' },
	{ key: 'transfer_url', label: 'Transfer URL', format: 'url', description: 'Set only when the render was transferred to your own storage.' },
	{ key: 'polling_url', label: 'Polling URL', format: 'url' },
	{ key: 'error_code', label: 'Error Code' },
	{ key: 'error_message', label: 'Error Message' },
	{
		key: 'error_details',
		label: 'Error Details',
		listItems: [
			{ key: 'layer', label: 'Layer' },
			{ key: 'message', label: 'Message' },
		],
	},
	...extra,
	{ key: 'passthrough', label: 'Passthrough' },
];

const layerItems: Fields = [
	{ key: 'name', label: 'Layer Name' },
	{ key: 'type', label: 'Layer Type' },
];

const templateFields: Fields = [
	{ key: 'uuid', label: 'Template UUID' },
	{ key: 'title', label: 'Title' },
	{ key: 'thumbnail', label: 'Thumbnail', format: 'image' },
	{ key: 'width', label: 'Width', format: 'number' },
	{ key: 'height', label: 'Height', format: 'number' },
	{ key: 'tags', label: 'Tags' },
	{ key: 'layers', label: 'Layers', labelKey: 'name', listItems: layerItems },
];

const deletedFields: Fields = [
	{ key: 'deleted', label: 'Deleted', format: 'boolean' },
	{ key: 'id', label: 'ID' },
];

export const placidSchemas = {
	image: { fields: renderFields({ urlKey: 'image_url', urlLabel: 'Image URL', extra: [{ key: 'errors', label: 'Errors' }] }) },
	pdf: { fields: renderFields({ urlKey: 'pdf_url', urlLabel: 'PDF URL', extra: [] }) },
	video: {
		fields: renderFields({
			urlKey: 'video_url',
			urlLabel: 'Video URL',
			extra: [
				{ key: 'status_display', label: 'Status Text' },
				{ key: 'srt_files', label: 'Subtitle Files' },
			],
		}),
	},
	template: { fields: templateFields },
	templates: {
		fields: [
			{ key: 'templates', label: 'Templates', labelKey: 'title', listItems: templateFields },
			{ key: 'has_more', label: 'Has More', format: 'boolean' },
		],
	},
	collections: {
		fields: [
			{
				key: 'collections',
				label: 'Collections',
				labelKey: 'title',
				listItems: [
					{ key: 'id', label: 'Collection ID' },
					{ key: 'title', label: 'Title' },
					{ key: 'template_uuids', label: 'Template UUIDs' },
				],
			},
			{ key: 'has_more', label: 'Has More', format: 'boolean' },
		],
	},
	media: {
		fields: [
			{
				key: 'media',
				label: 'Media',
				listItems: [
					{ key: 'file_key', label: 'File Key' },
					{ key: 'file_id', label: 'File URL', format: 'url' },
				],
			},
			{ key: 'url', label: 'URL', format: 'url', description: 'URL of the uploaded file, ready for a picture layer.' },
		],
	},
	deleted: { fields: deletedFields },
} satisfies Record<string, OutputSchema>;
