import {
  ActionContext,
  AppConnectionType,
  AppConnectionValueForAuthProperty,
  InputPropertyMap,
  StaticPropsValue,
  createMockActionContext,
} from '@activepieces/pieces-framework';
import { vi } from 'vitest';
import type { tinyfishAuth } from '../src/lib/auth';

export const sendRequest = vi.fn();

export function mockHttpClient() {
  return {
    httpClient: { sendRequest: (...args: unknown[]) => sendRequest(...args) },
  };
}

export const AUTH: AppConnectionValueForAuthProperty<typeof tinyfishAuth> = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'sk-tinyfish-test',
};

export function ok({ body, status = 200 }: { body: unknown; status?: number }) {
  sendRequest.mockResolvedValueOnce({ status, headers: {}, body });
}

export function fail({ status, body = { error: 'nope' } }: { status: number; body?: unknown }) {
  sendRequest.mockRejectedValueOnce(Object.assign(new Error(`status ${status}`), { response: { status, body } }));
}

export function lastRequest() {
  return sendRequest.mock.calls[sendRequest.mock.calls.length - 1][0];
}

export function runAction<Props extends InputPropertyMap>({
  action,
  propsValue,
}: {
  action: { props: Props; run: (context: ActionContext<typeof tinyfishAuth, Props>) => Promise<unknown> };
  propsValue: StaticPropsValue<Props>;
}): Promise<unknown> {
  const base = createMockActionContext<Props>({ propsValue });
  return action.run({ ...base, auth: AUTH });
}
