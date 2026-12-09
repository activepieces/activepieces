import { createCustomApiCallAction, httpClient, HttpMethod, toFailsafeOutput } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { zohoCrmAuth } from '../auth';
import { customApiAuthHeaders, getApiDomain, readField, verifiedTls, ZohoAuth } from '../common/client';
import { downloadFileName } from '../common/download-file-name';
import { customApiCallOutputSchema } from '../output-schemas';

const base = createCustomApiCallAction({
  props: {
    url: {
      description: 'Full URL, or a path relative to your Zoho CRM API (.../crm/v3).',
      placeholder: '/Leads',
    },
  },
  baseUrl: (auth) => {
    if (!auth) {
      return '';
    }
    try {
      return `${getApiDomain(auth)}/crm/v3`;
    } catch {
      return '';
    }
  },
  auth: zohoCrmAuth,
  authMapping: async (auth, propsValue) => customApiAuthHeaders({ auth, url: readField({ value: propsValue['url'], key: 'url' }) }),
});

const zohoCrmCustomApiCall = createAction({
  auth: zohoCrmAuth,
  name: base.name,
  displayName: base.displayName,
  description: 'Make a request to any Zoho CRM API endpoint, e.g. /Leads. The access token is added for you.',
  audience: 'human',
  classification: 'WRITE',
  outputSchema: customApiCallOutputSchema,
  aiMetadata: {
    description:
      'Sends any request to the Zoho CRM API of the connected data centre with the connection access token, for endpoints the other actions do not cover. Returns the status, headers and body. Can change data depending on the method.',
    idempotent: false,
  },
  props: base.props,
  propertyGroups: base.propertyGroups,
  async run({ auth, propsValue, files }) {
    const authorization = customApiAuthHeaders({ auth, url: readField({ value: propsValue.url, key: 'url' }) });
    const method = methodOf({ value: propsValue.method });
    const url = urlOf({ auth, value: propsValue.url });
    const request = {
      method,
      url,
      headers: {
        ...stringRecord({ value: propsValue.headers }),
        ...authorization,
      },
      queryParams: stringRecord({ value: propsValue.queryParams }),
      timeout: typeof propsValue.timeout === 'number' && propsValue.timeout > 0 ? propsValue.timeout * 1000 : 0,
      followRedirects: propsValue.followRedirects === true,
      body: bodyOf({ body: propsValue.body, bodyType: propsValue.body_type }),
      responseType: propsValue.response_is_binary ? ('arraybuffer' as const) : ('json' as const),
      redactBodyInErrors: true,
    };
    try {
      const response = await httpClient.sendRequest(request, { dispatcher: await verifiedTls() });
      const data: unknown = response.body;
      if (propsValue.response_is_binary && (Buffer.isBuffer(data) || data instanceof ArrayBuffer)) {
        const buffer = Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data));
        return { status: response.status, headers: response.headers, body: await files.write({ fileName: downloadFileName.fileNameForContentType({ contentType: response.headers?.['content-type'] }), data: buffer }) };
      }
      return { status: response.status, headers: response.headers, body: data };
    } catch (error) {
      if (propsValue.failsafe) {
        return toFailsafeOutput({ error, requestBody: '[redacted]' });
      }
      throw error;
    }
  },
});

function methodOf({ value }: { value: unknown }): HttpMethod {
  const method = Object.values(HttpMethod).find((option) => option === value);
  if (!method) {
    throw new Error('Method is required.');
  }
  return method;
}

function urlOf({ auth, value }: { auth: ZohoAuth; value: unknown }): string {
  const raw = readField({ value, key: 'url' });
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length === 0) {
    throw new Error('URL is required.');
  }
  if (text.split(/[/?#]/).some((part) => part === '..' || part.toLowerCase() === '%2e%2e')) {
    throw new Error('The URL must not contain ".." segments.');
  }
  const apiDomain = getApiDomain(auth);
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith('//')) {
    const parsed = new URL(text, apiDomain);
    if (parsed.origin !== new URL(apiDomain).origin || parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      throw new Error(`The URL must be on ${apiDomain}, so your Zoho CRM token is not sent anywhere else.`);
    }
    return parsed.toString();
  }
  return `${apiDomain}/crm/v3/${text.replace(/^\/+/, '')}`;
}

function stringRecord({ value }: { value: unknown }): Record<string, string> {
  if (typeof value !== 'object' || value === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      entry === undefined || entry === null ? [] : [[key, typeof entry === 'string' ? entry : JSON.stringify(entry)]]
    )
  );
}

function bodyOf({ body, bodyType }: { body: unknown; bodyType: unknown }): FormData | string | Record<string, unknown> | unknown[] | undefined {
  if (!bodyType || bodyType === 'none' || typeof body !== 'object' || body === null) {
    return undefined;
  }
  const data: unknown = Reflect.get(body, 'data');
  if (bodyType === 'raw') {
    return typeof data === 'string' ? data : undefined;
  }
  if (bodyType === 'json') {
    if (Array.isArray(data)) {
      return data;
    }
    return typeof data === 'object' && data !== null ? Object.fromEntries(Object.entries(data)) : undefined;
  }
  if (bodyType === 'form_data' && Array.isArray(data)) {
    const form = new FormData();
    for (const field of data) {
      const name: unknown = Reflect.get(field, 'fieldName');
      const text: unknown = Reflect.get(field, 'textFieldValue');
      const file: unknown = Reflect.get(field, 'fileFieldValue');
      if (typeof name !== 'string') {
        continue;
      }
      if (Reflect.get(field, 'fieldType') === 'file' && typeof file === 'object' && file !== null) {
        const fileData: unknown = Reflect.get(file, 'data');
        const filename: unknown = Reflect.get(file, 'filename');
        if (Buffer.isBuffer(fileData)) {
          form.append(name, new Blob([new Uint8Array(fileData)]), typeof filename === 'string' ? filename : 'file');
        }
      } else if (typeof text === 'string') {
        form.append(name, text);
      }
    }
    return form;
  }
  return undefined;
}

export { zohoCrmCustomApiCall };
