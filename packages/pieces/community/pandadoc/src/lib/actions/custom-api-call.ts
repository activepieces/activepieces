import { createCustomApiCallAction, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { isRecord, PANDADOC_API_BASE } from '../common/client';

const PANDADOC_HOST = 'api.pandadoc.com';
const PANDADOC_ORIGIN = `https://${PANDADOC_HOST}`;

const base = createCustomApiCallAction({
  auth: pandadocAuth,
  baseUrl: () => PANDADOC_API_BASE,
  authMapping: async (auth) => ({
    Authorization: `API-Key ${auth.secret_text.trim()}`,
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${PANDADOC_API_BASE}. Other hosts are called without your API key.`,
      placeholder: '/documents',
    },
  },
});

const baseWithoutKey = createCustomApiCallAction({
  auth: pandadocAuth,
  baseUrl: () => PANDADOC_API_BASE,
});

export const pandadocCustomApiCall = createAction({
  auth: pandadocAuth,
  name: 'custom_api_call',
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send a raw authenticated request to the PandaDoc REST API for endpoints no other step covers. The API key is sent only to https://api.pandadoc.com; a full URL on another host is called without it. Whether a retry is safe depends on the method and endpoint.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  errorHandlingOptions: base.errorHandlingOptions,
  async run(context) {
    const target = targetOf(readUrl(context.propsValue));
    if (target === 'refused') {
      const error = new Error(`Use a path such as /documents, or a full URL under ${PANDADOC_ORIGIN}.`);
      if (context.propsValue['failsafe']) {
        return toFailsafeOutput({ error, requestBody: undefined });
      }
      throw error;
    }
    return target === 'pandadoc' ? base.run(context) : baseWithoutKey.run(context);
  },
});

function readUrl(propsValue: unknown): string {
  const field = isRecord(propsValue) ? propsValue['url'] : undefined;
  return isRecord(field) && typeof field['url'] === 'string' ? field['url'] : '';
}

function targetOf(url: string): RequestTarget {
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return 'pandadoc';
  }
  if (!URL.canParse(url)) {
    return 'refused';
  }
  const target = new URL(url);
  if (target.hostname !== PANDADOC_HOST) {
    return 'other-host';
  }
  const hasLogin = target.username !== '' || target.password !== '';
  return target.origin === PANDADOC_ORIGIN && !hasLogin ? 'pandadoc' : 'refused';
}

type RequestTarget = 'pandadoc' | 'other-host' | 'refused';
