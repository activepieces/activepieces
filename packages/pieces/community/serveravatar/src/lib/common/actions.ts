import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, InputPropertyMap } from '@activepieces/pieces-framework';
import { serveravatarAuth } from '../auth';
import { serveravatarApi } from './client';
import { serveravatarProps } from './props';

export const serveravatarActions = { define, simple, finder, switcher };

function define({ name, displayName, description, ai, idempotent, classification, props, run }: Definition & { run: Run }) {
  return createAction({
    auth: serveravatarAuth,
    name,
    displayName,
    description,
    audience: 'both',
    classification,
    aiMetadata: { description: ai, idempotent },
    props,
    async run({ auth, propsValue }) {
      return run({ token: auth.secret_text, props: propsValue });
    },
  });
}

function simple({
  request,
  key,
  output = 'one',
  ...definition
}: Definition & {
  request: (props: Record<string, unknown>) => {
    method: HttpMethod;
    path: string;
    body?: Record<string, unknown>;
  };
  key?: string;
  output?: 'one' | 'rows';
}) {
  return define({
    ...definition,
    run: async ({ token, props }) => {
      const body = await serveravatarApi.call({ token, ...request(props) });
      return output === 'rows' ? serveravatarApi.items(body) : serveravatarApi.one({ body, key });
    },
  });
}

function finder({
  path,
  query,
  props,
  ...definition
}: Omit<Definition, 'classification' | 'idempotent'> & {
  path: (props: Record<string, unknown>) => string;
  query?: (props: Record<string, unknown>) => Record<string, string>;
}) {
  return define({
    ...definition,
    classification: 'SEARCH',
    idempotent: true,
    props: { ...props, limit: serveravatarProps.limit() },
    run: ({ token, props: values }) =>
      serveravatarApi.list({
        token,
        path: path(values),
        query: query?.(values),
        limit: serveravatarProps.limitOf(values['limit']),
      }),
  });
}

function switcher({
  noun,
  path,
  key,
  field,
  ...definition
}: Omit<Definition, 'classification' | 'idempotent'> & {
  noun: string;
  path: (props: Record<string, unknown>) => string;
  key: string;
  field: string;
}) {
  return define({
    ...definition,
    classification: 'WRITE',
    idempotent: true,
    props: {
      ...definition.props,
      state: serveravatarProps.choice({
        displayName: 'Enable or Disable',
        description: `What the ${noun} should be after this step. Nothing is changed when it is already that way.`,
        required: true,
        options: [
          { label: 'Enable', value: 'enable' },
          { label: 'Disable', value: 'disable' },
        ],
      }),
    },
    run: async ({ token, props }) => {
      const state = serveravatarProps.need({ value: props['state'], label: 'Enable or Disable' });
      if (state !== 'enable' && state !== 'disable') {
        throw new Error('Enable or Disable must be "enable" or "disable".');
      }
      const current = serveravatarApi.one({
        body: await serveravatarApi.call({ token, method: HttpMethod.GET, path: path(props) }),
        key,
      });
      const enabled = isOn(current[field]);
      if (enabled === undefined) {
        throw new Error(`ServerAvatar did not say whether the ${noun} is enabled, so nothing was changed.`);
      }
      const wanted = state === 'enable';
      const answer =
        enabled === wanted
          ? undefined
          : await serveravatarApi.call({ token, method: HttpMethod.GET, path: `${path(props)}/toggle` });
      return {
        id: current['id'] ?? null,
        name: current['name'] ?? null,
        enabled: wanted,
        changed: enabled !== wanted,
        message:
          answer === undefined
            ? `The ${noun} was already ${wanted ? 'enabled' : 'disabled'}.`
            : (serveravatarApi.one({ body: answer })['message'] ?? null),
      };
    },
  });
}

function isOn(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  const found = serveravatarApi.number(value);
  return found === undefined ? undefined : found === 1;
}

type Run = (context: { token: string; props: Record<string, unknown> }) => Promise<unknown>;

type Definition = {
  name: string;
  displayName: string;
  description: string;
  ai: string;
  idempotent: boolean;
  classification: 'READ' | 'SEARCH' | 'WRITE' | 'DESTRUCTIVE';
  props: InputPropertyMap;
};
