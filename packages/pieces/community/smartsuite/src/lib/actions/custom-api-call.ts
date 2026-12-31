import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { smartsuiteAuth } from '../auth';
import { smartSuiteClient } from '../common/client';
import { SMARTSUITE_API_URL, SMARTSUITE_WEBHOOKS_API_URL } from '../common/constants';

const KEY_HOSTS = [SMARTSUITE_API_URL, SMARTSUITE_WEBHOOKS_API_URL].map((url) => new URL(url).host);

const base = createCustomApiCallAction({
	auth: smartsuiteAuth,
	baseUrl: () => SMARTSUITE_API_URL,
	authMapping: async (auth) => smartSuiteClient.authHeaders(auth.props),
	props: {
		url: {
			description: `Full URL, or a path relative to ${SMARTSUITE_API_URL}. Only ${KEY_HOSTS.join(' and ')} get your API key.`,
			placeholder: '/solutions/',
		},
	},
});

const baseWithoutKey = createCustomApiCallAction({
	auth: smartsuiteAuth,
	baseUrl: () => SMARTSUITE_API_URL,
});

export const smartsuiteCustomApiCall = createAction({
	auth: smartsuiteAuth,
	name: 'custom_api_call',
	displayName: base.displayName,
	description: base.description,
	audience: 'human',
	classification: 'WRITE',
	props: base.props,
	propertyGroups: base.propertyGroups,
	errorHandlingOptions: base.errorHandlingOptions,
	async run(context) {
		const target = targetOf({ url: readUrl(context.propsValue) });
		if (target === 'refused') {
			const error = new Error(`Use a path such as /solutions/, or a full https URL on ${KEY_HOSTS.join(' or ')} without a port or login.`);
			if (context.propsValue.failsafe) {
				return toFailsafeOutput({ error, requestBody: undefined });
			}
			throw error;
		}
		return target === 'smartsuite' ? base.run(context) : baseWithoutKey.run(context);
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
	return typeof field.url === 'string' ? field.url : '';
}

function targetOf({ url }: { url: string }): 'smartsuite' | 'other' | 'refused' {
	if (!url.startsWith('http://') && !url.startsWith('https://')) {
		return 'smartsuite';
	}
	if (!URL.canParse(url)) {
		return 'other';
	}
	const target = new URL(url);
	if (!KEY_HOSTS.includes(target.hostname)) {
		return 'other';
	}
	const hasLogin = target.username !== '' || target.password !== '';
	return target.protocol === 'https:' && target.port === '' && !hasLogin ? 'smartsuite' : 'refused';
}
