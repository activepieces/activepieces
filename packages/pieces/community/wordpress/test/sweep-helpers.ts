import { HttpRequest, HttpResponse, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType } from '@activepieces/pieces-framework';
import { vi } from 'vitest';
import { wordpressAuth } from '../src';

export const SITE = 'https://blog.example.com';

export const props = { username: 'u', password: 'p', website_url: SITE };

export const auth: WordpressTestAuth = { type: AppConnectionType.CUSTOM_AUTH, props };

export function mockHttp(handler: (req: HttpRequest) => HttpResponse): HttpRequest[] {
  const sent: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req: HttpRequest) => {
    sent.push(req);
    if (sent.length > 60) throw new Error('loop');
    return handler(req);
  });
  return sent;
}

export async function validate({ auth: authProps }: { auth: typeof props }): Promise<ValidateResult> {
  const check = wordpressAuth.validate;
  if (!check) {
    throw new Error('validate is missing');
  }
  const result = await check({ auth: authProps, server: SERVER });
  return result.valid ? { valid: true } : { valid: false, error: result.error };
}

export function optionsOf(property: { options: unknown }) {
  return async (args: { auth: WordpressTestAuth }): Promise<DropdownResult> => {
    const loader = property.options;
    if (typeof loader !== 'function') {
      throw new Error('not a dynamic dropdown');
    }
    const result: unknown = await Reflect.apply(loader, property, [args, {}]);
    return readDropdownResult({ result });
  };
}

export async function runAction({
  action,
  propsValue,
  authOverride,
}: {
  action: { run: unknown };
  propsValue: Record<string, unknown>;
  authOverride?: WordpressTestAuth;
}): Promise<unknown> {
  const runner = action.run;
  if (typeof runner !== 'function') {
    throw new Error('not an action');
  }
  const ctx = { ...createContextBase(), propsValue, auth: authOverride ?? auth };
  return Reflect.apply(runner, action, [ctx]);
}

function createContextBase() {
  return {
    store: { put: async () => undefined, get: async () => null, delete: async () => undefined },
    files: { write: async () => 'file' },
    server: SERVER,
    run: { id: 'run', stop: () => undefined, pause: () => undefined },
  };
}

function readDropdownResult({ result }: { result: unknown }): DropdownResult {
  if (typeof result !== 'object' || result === null) {
    return { options: [] };
  }
  const options = 'options' in result && Array.isArray(result.options) ? result.options : [];
  const placeholder = 'placeholder' in result && typeof result.placeholder === 'string' ? result.placeholder : undefined;
  const disabled = 'disabled' in result && typeof result.disabled === 'boolean' ? result.disabled : undefined;
  return { options, placeholder, disabled };
}

const SERVER = {
  apiUrl: 'http://localhost/api/',
  publicUrl: 'http://localhost/',
  token: 'token',
  mintOidcToken: async () => 'token',
};

type WordpressTestAuth = { type: AppConnectionType.CUSTOM_AUTH; props: typeof props };

type ValidateResult = { valid: boolean; error?: string };

type DropdownResult = { options: unknown[]; placeholder?: string; disabled?: boolean };
