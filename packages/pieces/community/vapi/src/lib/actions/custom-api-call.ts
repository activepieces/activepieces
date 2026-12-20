import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { vapiAuth, VAPI_BASE_URL } from '../auth';

const base = createCustomApiCallAction({
  baseUrl: () => VAPI_BASE_URL,
  auth: vapiAuth,
  authMapping: async (auth) => ({
    Authorization: `Bearer ${auth.secret_text.trim()}`,
  }),
  props: {
    url: {
      description: `Full URL, or a path relative to ${VAPI_BASE_URL}`,
      placeholder: '/call',
    },
  },
});

export const vapiCustomApiCall = createAction({
  auth: vapiAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  audience: 'human',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send a raw authenticated request to the Vapi REST API for endpoints no other step covers. The URL must stay on https://api.vapi.ai. Whether a retry is safe depends on the method and endpoint.',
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
    assertOnVapiApi(readUrl(context.propsValue));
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

function assertOnVapiApi(url: string): void {
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) {
    return;
  }
  const allowed = new URL(VAPI_BASE_URL);
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new Error(
      `"${url}" is not a valid URL. Use a path such as /call, or a full URL under ${VAPI_BASE_URL}.`
    );
  }
  if (target.origin !== allowed.origin || target.username !== '' || target.password !== '') {
    throw new Error(
      `Custom API Call only sends your Vapi API key to ${VAPI_BASE_URL}. Use a path such as /call, or a full URL under that address.`
    );
  }
}
