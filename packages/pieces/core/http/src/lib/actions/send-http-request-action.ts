import {
  httpClient,
  HttpHeaders,
  HttpMethod,
  HttpRequest,
  AuthenticationType,
  acceptsRequestBody,
} from '@activepieces/pieces-common';
import {
  createAction,
  DynamicPropsValue,
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';
import { assertNotNullOrUndefined } from '@activepieces/pieces-framework';
import { httpFailureUtils } from '../common/failure';
import { httpMethodDropdown, rawContentTypeDropdown } from '../common/props';
import { httpRequestUtils } from '../common/request';
import { Agent, Dispatcher, EnvHttpProxyAgent, ProxyAgent } from 'undici';

enum AuthType {
  NONE = 'NONE',
  BASIC = AuthenticationType.BASIC,
  BEARER_TOKEN = AuthenticationType.BEARER_TOKEN,
}

export const httpSendRequestAction = createAction({
  audience: 'both',
  name: 'send_request',
  classification: 'WRITE',
  displayName: 'Send HTTP request',
  description: 'Call any URL with a chosen method, optional authentication and body.',
  aiMetadata: { description: 'Sends an HTTP request to any URL with a chosen method, optional Basic or Bearer auth, an optional JSON, raw or multipart body, and can retry or continue the flow on 4xx/5xx. Use it as the generic escape hatch for an API with no dedicated piece — prefer that app\'s own piece when one exists, and Parse URL to pull a URL apart without calling it. Requires an absolute URL and a method; not idempotent, since a call\'s effect follows the method and POST/PATCH-style calls mutate remote data.', idempotent: false },
  props: {
    method: httpMethodDropdown,
    url: Property.ShortText({
      displayName: 'URL',
      description: 'The full URL to call, including https:// or http://',
      required: true,
      placeholder: 'https://api.example.com/v1/users',
    }),
    headers: Property.Object({
      displayName: 'Headers',
      description: 'Sent with the request as key-value pairs.',
      required: false,
    }),
    queryParams: Property.Object({
      displayName: 'Query params',
      description: 'Appended to the URL as a query string.',
      required: false,
    }),
    authType: Property.StaticDropdown<AuthType>({
      displayName: 'Authentication',
      required: false,
      defaultValue: AuthType.NONE,
      options: {
        disabled: false,
        options: [
          { label: 'None', value: AuthType.NONE },
          { label: 'Basic Auth', value: AuthType.BASIC },
          { label: 'Bearer Token', value: AuthType.BEARER_TOKEN },
        ],
      },
    }),
    authFields: Property.DynamicProperties({
      displayName: 'Authentication Fields',
      required: false,
      auth: PieceAuth.None(),
      refreshers: ['authType'],
      props: async ({ authType }): Promise<DynamicPropsValue> => {
        if (authType === AuthType.BASIC) {
          return {
            username: Property.ShortText({
              displayName: 'Username',
              description: 'The username for authentication.',
              required: true,
            }),
            password: Property.ShortText({
              displayName: 'Password',
              description: 'Leave empty if the API needs none. Visible in flow exports; prefer HTTP (OAuth2).',
              required: false,
            }),
          };
        }
        if (authType === AuthType.BEARER_TOKEN) {
          return {
            token: Property.ShortText({
              displayName: 'Token',
              description: 'Stored in the flow and visible in exports. Prefer HTTP (OAuth2).',
              required: true,
            }),
          };
        }
        return {};
      },
    }),
    body_type: Property.Dropdown({
      displayName: 'Body Type',
      description: 'How to encode the request body.',
      required: false,
      defaultValue: 'none',
      auth: PieceAuth.None(),
      refreshers: ['method'],
      options: async ({ method }) => {
        if (!acceptsRequestBody(method as HttpMethod)) {
          return {
            disabled: true,
            placeholder: 'Not available for GET or HEAD requests',
            options: [],
          };
        }
        return {
          disabled: false,
          options: [
            { label: 'None', value: 'none' },
            { label: 'JSON', value: 'json' },
            { label: 'Form Data', value: 'form_data' },
            { label: 'Raw', value: 'raw' },
          ],
        };
      },
    }),
    body: Property.DynamicProperties({
      displayName: 'Body',
      refreshers: ['body_type', 'method'],
      required: false,
      auth: PieceAuth.None(),
      props: async ({ body_type, method }): Promise<DynamicPropsValue> => {
        if (!acceptsRequestBody(method as HttpMethod)) {
          return {};
        }
        if (body_type === 'json') {
          return {
            data: Property.Json({
              displayName: 'JSON Body',
              required: true,
            }),
          };
        }
        if (body_type === 'raw') {
          return {
            data: Property.LongText({
              displayName: 'Raw Body',
              required: true,
            }),
            content_type: rawContentTypeDropdown,
          };
        }
        if (body_type === 'form_data') {
          return {
            data: Property.Array({
              displayName: 'Form Data',
              required: true,
              properties: {
                fieldName: Property.ShortText({
                  displayName: 'Field Name',
                  required: true,
                }),
                fieldType: Property.StaticDropdown({
                  displayName: 'Field Type',
                  required: true,
                  options: {
                    disabled: false,
                    options: [
                      { label: 'Text', value: 'text' },
                      { label: 'File', value: 'file' },
                    ],
                  },
                }),
                textFieldValue: Property.LongText({
                  displayName: 'Text Field Value',
                  required: false,
                }),
                fileFieldValue: Property.File({
                  displayName: 'File Field Value',
                  required: false,
                }),
              },
            }),
          };
        }
        return {};
      },
    }),
    response_is_binary: Property.Checkbox({
      displayName: 'Response is Binary',
      description: 'Return the response as base64, for files like PDFs.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
    use_proxy: Property.Checkbox({
      displayName: 'Use Proxy',
      defaultValue: false,
      description: 'Route this request through an HTTP proxy.',
      required: false,
      advanced: true,
    }),
    proxy_settings: Property.DynamicProperties({
      auth: PieceAuth.None(),
      displayName: 'Proxy Settings',
      refreshers: ['use_proxy'],
      required: false,
      advanced: true,
      props: async ({ use_proxy }): Promise<DynamicPropsValue> => {
        if (!use_proxy) return {};

        return {
          proxy_host: Property.ShortText({
            displayName: 'Proxy Host',
            required: true,
            placeholder: 'proxy.example.com',
          }),
          proxy_port: Property.Number({
            displayName: 'Proxy Port',
            required: true,
          }),
          proxy_username: Property.ShortText({
            displayName: 'Proxy Username',
            required: false,
          }),
          proxy_password: Property.ShortText({
            displayName: 'Proxy Password',
            description: 'Stored in the flow and visible in exports.',
            required: false,
          }),
        };
      },
    }),
    timeout: Property.Number({
      displayName: 'Timeout',
      description: 'Seconds to wait for a response. Empty: up to the flow limit (10 min).',
      required: false,
      min: 1,
      advanced: true,
    }),
    followRedirects: Property.Checkbox({
      displayName: 'Follow redirects',
      description: 'Follow 3xx redirects instead of returning the response.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
    failureMode: Property.StaticDropdown({
      displayName: 'On Failure',
      required: false,
      defaultValue: 'continue_none',
      options: {
        disabled: false,
        options: [
          { label: 'Retry on all errors (4xx, 5xx)', value: 'retry_all' },
          { label: 'Retry on internal errors (5xx)', value: 'retry_5xx' },
          { label: 'Do not retry', value: 'retry_none' },
          { label: 'Continue flow on all errors', value: 'continue_all' },
          { label: 'Continue flow on 4xx errors', value: 'continue_4xx' },
          { label: 'Do not continue (stop the flow)', value: 'continue_none' },
        ],
      },
      advanced: true,
    })
  },
  propertyGroups: [
    {
      key: 'request',
      display: 'section',
      label: 'Request',
      icon: 'send',
      props: ['method', 'url', 'headers', 'queryParams'],
    },
    {
      key: 'authentication',
      display: 'section',
      label: 'Credentials',
      icon: 'user',
      props: ['authType', 'authFields'],
    },
    {
      key: 'payload',
      display: 'section',
      label: 'Data to send',
      icon: 'code',
      props: ['body_type', 'body'],
    },
  ],
  errorHandlingOptions: {
    continueOnFailure: { hide: true, defaultValue: false },
    retryOnFailure: { hide: true, defaultValue: false },
  },
  async run(context) {
    const {
      method,
      url,
      headers,
      queryParams,
      body,
      body_type,
      response_is_binary,
      timeout,
      failureMode,
      use_proxy,
      authType,
      authFields,
      followRedirects,
    } = context.propsValue;

    assertNotNullOrUndefined(method, 'Method');
    assertNotNullOrUndefined(url, 'URL');

    const timeoutMs = timeout ? Math.ceil(timeout * 1000) : undefined;
    const typedHeaders = httpRequestUtils.toSendableHeaders(headers);
    const request: HttpRequest = {
      method,
      url,
      headers: typedHeaders,
      queryParams: httpRequestUtils.toSendableQueryParams(queryParams),
      timeout: timeoutMs ?? 0,
      followRedirects,
      verbatim: true,
    };
    let dispatcher: Dispatcher | undefined;

    switch (authType) {
      case AuthType.BASIC:
        if (authFields) {
          request.authentication = {
            username: authFields['username'] ?? '',
            password: authFields['password'] ?? '',
            type: AuthenticationType.BASIC,
          };
        }
        break;
      case AuthType.BEARER_TOKEN:
        if (authFields) {
          request.authentication = {
            token: authFields['token'],
            type: AuthenticationType.BEARER_TOKEN,
          };
        }
        break;
    }

    if (response_is_binary) {
      request.responseType = 'arraybuffer';
    }

    const apiRequest = async () => {
      if (body && body_type === 'form_data') {
        if (acceptsRequestBody(method)) {
          const formData = httpRequestUtils.toFormData(body);
          request.body = formData;
          request.headers = { ...typedHeaders, ...formData.getHeaders() };
        }
      } else if (body) {
        const sendable = httpRequestUtils.toBody({ method, bodyType: body_type, body, headers: typedHeaders });
        request.body = sendable.body;
        request.headers = sendable.headers;
      }
      dispatcher ??= createDispatcher({
        timeoutMs,
        proxySettings: use_proxy ? context.propsValue.proxy_settings ?? {} : undefined,
      });
      return await httpClient.sendRequest(request, { dispatcher });
    };

    try {
      for (let attempt = 1; ; attempt++) {
        try {
          const response = await apiRequest();
          return handleBinaryResponse(
            response.body,
            response.status,
            response.headers,
            response_is_binary
          );
        } catch (error) {
          switch (httpFailureUtils.nextStep({ error, failureMode, attempt })) {
            case 'retry':
              await httpFailureUtils.waitBeforeRetry({ error, attempt });
              break;
            case 'continue':
              return httpFailureUtils.toOutput({ error, requestBody: request.body });
            case 'throw':
              throw error;
          }
        }
      }
    } finally {
      await dispatcher?.close().catch(() => undefined);
    }
  },
});

const createDispatcher = ({
  timeoutMs,
  proxySettings,
}: {
  timeoutMs: number | undefined;
  proxySettings: DynamicPropsValue | undefined;
}): Dispatcher => {
  const responseTimeouts = { headersTimeout: timeoutMs ?? 0, bodyTimeout: timeoutMs ?? 0 };
  if (proxySettings === undefined) {
    const options = {
      ...responseTimeouts,
      ...(timeoutMs === undefined ? {} : { connect: { timeout: timeoutMs } }),
    };
    const usesEnvProxy = process.env['NODE_USE_ENV_PROXY'] === '1' || process.env['NODE_OPTIONS']?.includes('--use-env-proxy');
    return usesEnvProxy
      ? new EnvHttpProxyAgent({ ...options, proxyTls: { timeout: timeoutMs }, requestTls: { timeout: timeoutMs } })
      : new Agent(options);
  }
  const { proxy_host, proxy_port, proxy_username, proxy_password } = proxySettings;
  assertNotNullOrUndefined(proxy_host, 'Proxy Host');
  assertNotNullOrUndefined(proxy_port, 'Proxy Port');
  const credentials = proxy_username && proxy_password ? `${proxy_username}:${proxy_password}@` : '';
  return new ProxyAgent({
    ...responseTimeouts,
    uri: `http://${credentials}${proxy_host}:${proxy_port}`,
    proxyTls: { timeout: timeoutMs },
    requestTls: { timeout: timeoutMs },
  });
};

const handleBinaryResponse = (
  bodyContent: string | ArrayBuffer | Buffer,
  status: number,
  headers?: HttpHeaders,
  isBinary?: boolean
) => {
  let body;

  if (isBinary && isBinaryBody(bodyContent)) {
    body = Buffer.from(bodyContent as unknown as string).toString('base64');
  } else {
    body = bodyContent;
  }

  return { status, headers, body };
};

const isBinaryBody = (body: string | ArrayBuffer | Buffer) => {
  return body instanceof ArrayBuffer || Buffer.isBuffer(body);
};
