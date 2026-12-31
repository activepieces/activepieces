import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { placidAuth } from '../auth';
import { PLACID_BASE_URL } from '../common';

const PLACID_HOST = 'api.placid.app';
const PLACID_ORIGIN = `https://${PLACID_HOST}`;

const base = createCustomApiCallAction({
	auth: placidAuth,
	baseUrl: () => PLACID_BASE_URL,
	authMapping: async (auth) => ({
		Authorization: `Bearer ${auth.secret_text.trim()}`,
	}),
	props: {
		url: {
			description: `Full URL, or a path relative to ${PLACID_BASE_URL}. Other hosts are called without your API key.`,
		},
	},
});

const baseWithoutKey = createCustomApiCallAction({
	auth: placidAuth,
	baseUrl: () => PLACID_BASE_URL,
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
			'Send a raw authenticated request to the Placid REST API for endpoints no other step covers. The API key is sent only to https://api.placid.app; a full URL on another host, such as the link of a finished file, is called without it. Whether a retry is safe depends on the method and endpoint.',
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
		const sendsKey = isPlacidApi(readUrl(context.propsValue));
		return sendsKey ? base.run(context) : baseWithoutKey.run(context);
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

function isPlacidApi(url: string): boolean {
	if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
		return true;
	}
	let target: URL;
	try {
		target = new URL(url);
	} catch {
		throw new Error(
			`"${url}" is not a valid URL. Use a path such as /templates, or a full URL under ${PLACID_ORIGIN}.`
		);
	}
	if (target.username !== '' || target.password !== '') {
		throw new Error('Remove the user name and password from the URL.');
	}
	if (target.origin === PLACID_ORIGIN) {
		return true;
	}
	if (target.hostname === PLACID_HOST || !['http:', 'https:'].includes(target.protocol)) {
		throw new Error(`Use a path such as /templates, or a full URL under ${PLACID_ORIGIN}.`);
	}
	return false;
}
