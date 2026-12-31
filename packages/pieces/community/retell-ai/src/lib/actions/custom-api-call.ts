import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { retellAiAuth } from '../common/auth';
import { apiKeyOf, RETELL_BASE_URL } from '../common/client';

const RETELL_HOST = new URL(RETELL_BASE_URL).hostname;

const base = createCustomApiCallAction({
  auth: retellAiAuth,
  baseUrl: () => RETELL_BASE_URL,
  authMapping: async (auth) => ({
    Authorization: `Bearer ${apiKeyOf(auth)}`,
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${RETELL_BASE_URL}. Other hosts are called without your API key.`,
      placeholder: '/list-voices',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: retellAiAuth,
  baseUrl: () => RETELL_BASE_URL,
});

export const retellCustomApiCall = createAction({
  auth: retellAiAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const target = targetOf(readUrl(context.propsValue.url));
    if (target === 'refused') {
      const error = new Error(`Use a path such as /list-voices, or a full URL under ${RETELL_BASE_URL}.`);
      const { failsafe, body, body_type } = context.propsValue;
      if (failsafe) {
        return toFailsafeOutput({ error, requestBody: body_type ? body?.['data'] : body });
      }
      throw error;
    }
    return target === 'retell' ? base.run(context) : baseWithoutKey.run(context);
  },
});

function readUrl(value: unknown): string {
  if (typeof value !== 'object' || value === null || !('url' in value)) {
    return '';
  }
  return typeof value.url === 'string' ? value.url.trim() : '';
}

function targetOf(url: string): RequestTarget {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) {
    return 'retell';
  }
  if (!URL.canParse(url)) {
    return 'refused';
  }
  const target = new URL(url);
  const hasLogin = target.username !== '' || target.password !== '';
  if (target.origin === RETELL_BASE_URL && !hasLogin) {
    return 'retell';
  }
  const isWeb = target.protocol === 'http:' || target.protocol === 'https:';
  return target.hostname === RETELL_HOST || !isWeb ? 'refused' : 'other';
}

type RequestTarget = 'retell' | 'other' | 'refused';
