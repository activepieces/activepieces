import { createAction, Property } from '@activepieces/pieces-framework';
import { stringWebAccessAuth } from '../auth';
import { PageFormat, stringWebAccessPage } from '../common/page';

export const sendRequest = createAction({
  auth: stringWebAccessAuth,
  name: 'send_request',
  classification: 'WRITE',
  displayName: 'Send Request To URL',
  description: 'Send a POST, PUT or PATCH request with a body to a URL and return the response.',
  audience: 'both',
  aiMetadata: {
    description:
      'Sends a POST, PUT or PATCH request with a JSON body to a URL and returns the response content with its status code. Use it for endpoints that only answer a request with a body, such as a GraphQL query or a search form; use Fetch URL for a plain GET. The destination may treat the request as a change, so a retry can repeat it.',
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'URL',
      description: 'The full address to send the request to.',
      required: true,
    }),
    method: Property.StaticDropdown<RequestMethod, true>({
      displayName: 'Method',
      required: true,
      defaultValue: 'POST',
      options: {
        disabled: false,
        options: [
          { label: 'POST', value: 'POST' },
          { label: 'PUT', value: 'PUT' },
          { label: 'PATCH', value: 'PATCH' },
        ],
      },
    }),
    body: Property.Json({
      displayName: 'Body',
      description: 'The JSON body to send, exactly as the destination expects it.',
      required: true,
    }),
    headers: Property.Object({
      displayName: 'Custom Headers',
      description: 'Request headers to send, up to 50, for example an `Authorization` header the destination needs.',
      required: false,
    }),
    format: Property.StaticDropdown<PageFormat, true>({
      displayName: 'Response Format',
      description: 'Original returns the response as the site sent it. Markdown converts an HTML response.',
      required: true,
      defaultValue: 'original',
      options: {
        disabled: false,
        options: [
          { label: 'Original', value: 'original' },
          { label: 'Markdown', value: 'markdown' },
        ],
      },
    }),
  },
  async run(context) {
    const { propsValue } = context;
    const headers = stringWebAccessPage.headersToSend({ headers: propsValue.headers });
    return stringWebAccessPage.fetchPage({
      apiKey: context.auth.secret_text,
      format: propsValue.format,
      operation: 'request',
      body: {
        url: propsValue.url,
        method: propsValue.method,
        body: propsValue.body,
        ...(headers !== null ? { headers } : {}),
      },
    });
  },
});

type RequestMethod = 'POST' | 'PUT' | 'PATCH';
