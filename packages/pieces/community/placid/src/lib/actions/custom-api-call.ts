import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { placidAuth } from '../auth';
import { PLACID_BASE_URL } from '../common';

const PLACID_ORIGIN = 'https://api.placid.app';

const base = createCustomApiCallAction({
	auth: placidAuth,
	baseUrl: () => PLACID_BASE_URL,
	authMapping: async (auth) => ({
		Authorization: `Bearer ${auth.secret_text.trim()}`,
	}),
	props: {
		url: {
			description: `Full URL, or a path relative to ${PLACID_BASE_URL}`,
			placeholder: '/templates',
		},
	},
});

export const placidCustomApiCall = createAction({
	auth: placidAuth,
	name: base.name,
	displayName: base.displayName,
	description: base.description,
	audience: 'human',
	classification: 'WRITE',
	aiMetadata: {
		description:
			'Send a raw authenticated request to the Placid REST API for endpoints no other step covers. The URL must stay on https://api.placid.app. Whether a retry is safe depends on the method and endpoint.',
		idempotent: false,
	},
	props: base.props,
	propertyGroups: base.propertyGroups,
	errorHandlingOptions: base.errorHandlingOptions,
	outputSchema: {
		fields: [
			{ key: 'status', label: 'Status Code', format: 'number' },
			{ key: 'body', label: 'Body' },
		],
	},
	async run(context) {
		assertOnPlacidApi(readUrl(context.propsValue));
		return base.run(context);
	},
});

function readUrl(propsValue: unknown): string {
	if (typeof propsValue !== 'object' || propsValue === null || !('url' in propsValue)) {
		return '';
	}
	const field = propsValue.url;
	if (typeof field !== 'object' || field === null || !('url' in field)) {
		return '';
	}
	return typeof field.url === 'string' ? field.url.trim() : '';
}

function assertOnPlacidApi(url: string): void {
	if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
		return;
	}
	let target: URL;
	try {
		target = new URL(url);
	} catch {
		throw new Error(
			`"${url}" is not a valid URL. Use a path such as /templates, or a full URL under ${PLACID_ORIGIN}.`
		);
	}
	if (target.origin !== PLACID_ORIGIN || target.username !== '' || target.password !== '') {
		throw new Error(
			`Custom API Call only sends your Placid API key to ${PLACID_ORIGIN}. Use a path such as /templates, or a full URL under that address.`
		);
	}
}
