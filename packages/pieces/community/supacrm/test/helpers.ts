import { HttpError } from '@activepieces/pieces-common';
import { AppConnectionType, createMockActionContext, InputPropertyMap } from '@activepieces/pieces-framework';

export function testAuth({ baseUrl }: { baseUrl?: string } = {}) {
  return {
    type: AppConnectionType.CUSTOM_AUTH,
    props: { api_key: ' bk_test ', base_url: baseUrl },
  } as const;
}

export function runAction({
  action,
  propsValue,
  baseUrl,
}: {
  action: { run: unknown };
  propsValue: Record<string, unknown>;
  baseUrl?: string;
}): Promise<unknown> {
  const base = createMockActionContext<InputPropertyMap>({ propsValue: {} });
  const run = action.run;
  if (typeof run !== 'function') {
    throw new Error('action has no run');
  }
  return Reflect.apply(run, action, [{ ...base, propsValue, auth: testAuth({ baseUrl }) }]);
}

export function toolAnswer({ value, refused = false }: { value: unknown; refused?: boolean }) {
  return {
    status: 200,
    headers: {},
    body: {
      jsonrpc: '2.0',
      id: 1,
      result: { ...(refused ? { isError: true } : {}), content: [{ type: 'text', text: JSON.stringify(value) }] },
    },
  };
}

export function httpError({ status, body }: { status: number; body: unknown }) {
  return new HttpError({}, { status, responseBody: body });
}
