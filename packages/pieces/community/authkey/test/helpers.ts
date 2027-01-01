import { httpClient, HttpError, HttpRequest } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';

export const API_KEY = 'key_test_123';

export function secretAuth({ key = ` ${API_KEY} ` }: { key?: string } = {}) {
  return { type: AppConnectionType.SECRET_TEXT as const, secret_text: key };
}

export function mockHttp() {
  return vi.spyOn(httpClient, 'sendRequest');
}

export function okResponse({ body }: { body: unknown }) {
  return { status: 200, headers: {}, body };
}

export function httpError({ status, body }: { status: number; body: unknown }) {
  return new HttpError(undefined, { status, responseBody: body });
}

export function requestOf({ spy, call = 0 }: { spy: ReturnType<typeof mockHttp>; call?: number }): HttpRequest {
  const args = spy.mock.calls[call];
  if (!args) {
    throw new Error(`No HTTP call at index ${call}`);
  }
  return args[0];
}

export function propertyContext() {
  const { server, project, flows, connections } = createMockActionContext({ propsValue: {} });
  return { server, project, flows, connections };
}

export function runAction({
  action,
  propsValue,
  auth = secretAuth(),
}: {
  action: { run: (context: never) => Promise<unknown> };
  propsValue: Record<string, unknown>;
  auth?: ReturnType<typeof secretAuth>;
}): Promise<unknown> {
  const context = { ...createMockActionContext({ propsValue: {} }), propsValue, auth };
  return Reflect.apply(action.run, action, [context]);
}
