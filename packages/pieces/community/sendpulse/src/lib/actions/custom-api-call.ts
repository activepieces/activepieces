import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { getAccessToken, SENDPULSE_BASE_URL } from '../common/client';

const SENDPULSE_HOST = new URL(SENDPULSE_BASE_URL).hostname;
const SENDPULSE_ORIGIN = `https://${SENDPULSE_HOST}`;

const base = createCustomApiCallAction({
  auth: sendpulseAuth,
  baseUrl: () => SENDPULSE_BASE_URL,
  authMapping: async (auth) => {
    const token = await getAccessToken({ auth: auth.props, useCache: false });
    return {
      Authorization: `Bearer ${token}`,
    };
  },
  props: {
    url: {
      description: `Full URL, or a path relative to ${SENDPULSE_BASE_URL}. Other hosts are called without your access token.`,
      placeholder: '/addressbooks',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: sendpulseAuth,
  baseUrl: () => SENDPULSE_BASE_URL,
});

export const sendpulseCustomApiCall = createAction({
  auth: sendpulseAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: 'Send any request to the SendPulse API. Your access token is added for you.',
  audience: 'human',
  classification: 'WRITE',
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    let sendsKey: boolean;
    try {
      sendsKey = isSendPulseApi(readUrl(context.propsValue));
    } catch (error) {
      if (context.propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: context.propsValue.body });
      }
      throw error;
    }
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

function isSendPulseApi(url: string): boolean {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return true;
  }
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error(`"${url}" is not a valid URL. Use a path such as /addressbooks, or a full URL under ${SENDPULSE_ORIGIN}.`);
  }
  const hasLogin = target.username !== '' || target.password !== '';
  if (target.origin === SENDPULSE_ORIGIN && !hasLogin) {
    return true;
  }
  if (target.hostname === SENDPULSE_HOST || !['http:', 'https:'].includes(target.protocol)) {
    throw new Error(`Use a path such as /addressbooks, or a full URL under ${SENDPULSE_ORIGIN}.`);
  }
  return false;
}
