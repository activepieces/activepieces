import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { servicenowAuth } from '../common/props';

const base = createCustomApiCallAction({
  auth: servicenowAuth,
  baseUrl: (auth) => (auth ? auth.props.instanceUrl.replace(/\/$/, '') : ''),
  authMapping: async (auth) => {
    const credentials = Buffer.from(`${auth.props.username}:${auth.props.password}`).toString('base64');
    return {
      Authorization: `Basic ${credentials}`,
    };
  },
  props: {
    url: {
      description: 'Full URL, or a path relative to your instance URL.',
      placeholder: '/api/now/table/incident',
    },
  },
});

export const customApiCallAction = createAction({
  auth: servicenowAuth,
  name: base.name,
  displayName: base.displayName,
  description: base.description,
  props: base.props,
  propertyGroups: base.propertyGroups,
  audience: 'human',
  classification: 'WRITE',
  outputSchema: {
    fields: [
      { key: 'status', label: 'Status Code', format: 'number' },
      { key: 'body', label: 'Body' },
    ],
  },
  async run(context) {
    assertInstanceUrl({ value: context.propsValue.url, instanceUrl: context.auth.props.instanceUrl });
    return base.run(context);
  },
});

function assertInstanceUrl({ value, instanceUrl }: { value: unknown; instanceUrl: string }): void {
  const raw: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'url') : undefined;
  if (typeof raw !== 'string') {
    return;
  }
  const text = raw.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text) && !text.startsWith('//')) {
    return;
  }
  const instance = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(instanceUrl) ? instanceUrl : `https://${instanceUrl}`);
  const { origin, username, password } = new URL(text, instance);
  if (origin !== instance.origin || username || password) {
    throw new Error(`The URL must be on ${instance.origin}, so your password is not sent anywhere else.`);
  }
}
