import {
  AuthenticationType,
  HttpError,
  HttpMethod,
  httpClient,
  QueryParams,
} from '@activepieces/pieces-common';
import { tryCatch } from '@activepieces/pieces-framework';
import type { GroqAuthValue } from './types';

function baseUrl(): string {
  return 'https://api.groq.com/openai/v1';
}

async function request<T>({
  auth,
  method,
  path,
  query,
  body,
  headers,
}: RequestParams & { auth: GroqAuthValue }): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${baseUrl()}${path}`,
    authentication: {
      type: AuthenticationType.BEARER_TOKEN,
      token: auth.secret_text,
    },
    headers,
    queryParams: query,
    body,
  });
  return response.body;
}

async function requestBuffer({
  auth,
  method,
  path,
  body,
}: RequestParams & { auth: GroqAuthValue }): Promise<Buffer> {
  const { data: response, error } = await tryCatch(() =>
    httpClient.sendRequest<ArrayBuffer>({
      method,
      url: `${baseUrl()}${path}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.secret_text,
      },
      body,
      responseType: 'arraybuffer',
    })
  );
  if (error) {
    throw withParsedBody({ error });
  }
  return Buffer.from(response.body);
}

async function requestText({
  auth,
  method,
  path,
  body,
  headers,
}: RequestParams & { auth: GroqAuthValue }): Promise<string> {
  const { data: response, error } = await tryCatch(() =>
    httpClient.sendRequest<string>({
      method,
      url: `${baseUrl()}${path}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.secret_text,
      },
      headers,
      body,
      responseType: 'text',
    })
  );
  if (error) {
    throw withParsedBody({ error });
  }
  return response.body;
}

function withParsedBody({ error }: { error: Error }): Error {
  if (!(error instanceof HttpError)) {
    return error;
  }
  const { status, body } = error.response;
  if (typeof body !== 'string') {
    return error;
  }
  try {
    return new HttpError(error.request.body, { status, responseBody: JSON.parse(body) });
  } catch {
    return error;
  }
}

export const groqClient = { baseUrl, request, requestBuffer, requestText };

type RequestParams = {
  method: HttpMethod;
  path: string;
  query?: QueryParams;
  body?: unknown;
  headers?: Record<string, string>;
};
