import { Property } from '@activepieces/pieces-framework';
import { lusorAuth } from './auth';
import { isPlainObject, LusorClient, redactSecret } from './client';

export function deviceProp(
  description = 'Target phone. Leave empty when your workspace has one phone.',
) {
  return Property.Dropdown<string, false, typeof lusorAuth>({
    auth: lusorAuth,
    displayName: 'Device',
    description,
    required: false,
    refreshers: ['workspaceId', 'baseUrl'],
    options: async ({ auth, workspaceId, baseUrl }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Lusor API key first',
        };
      }
      try {
        const client = new LusorClient({
          apiKey: auth.secret_text,
          baseUrl: typeof baseUrl === 'string' ? baseUrl : undefined,
        });
        const response = await client.listPhones(
          typeof workspaceId === 'string' && workspaceId.trim().length > 0
            ? workspaceId.trim()
            : undefined,
        );
        const devices = Array.isArray(response['data']) ? response['data'] : [];
        const options = devices
          .filter(
            (entry): entry is Record<string, unknown> =>
              isPlainObject(entry) &&
              typeof entry['id'] === 'string' &&
              entry['id'].trim().length > 0,
          )
          .map((device) => {
            const id = String(device['id']).trim();
            const rawName = device['name'];
            const name =
              typeof rawName === 'string' && rawName.trim().length > 0
                ? rawName.trim()
                : id;
            const rawPlatform = device['platform'];
            const platform =
              typeof rawPlatform === 'string' && rawPlatform.trim().length > 0
                ? `, ${rawPlatform.trim()}`
                : '';
            const state = device['connected'] === true ? 'connected' : 'offline';
            return {
              label: `${name} (${state}${platform})`,
              value: id,
            };
          });
        return {
          disabled: false,
          options,
          placeholder:
            options.length === 0 ? 'No phones found in workspace' : 'Select a phone',
        };
      } catch (error) {
        const rawMessage = error instanceof Error ? error.message : String(error);
        return {
          disabled: true,
          options: [],
          placeholder: redactSecret(rawMessage, auth.secret_text),
        };
      }
    },
  });
}

export function workspaceIdProp() {
  return Property.ShortText({
    displayName: 'Workspace ID',
    description: 'Optional workspace ID override.',
    required: false,
  });
}

export function waitProp(description: string) {
  return Property.Checkbox({
    displayName: 'Wait for Completion',
    description,
    required: false,
    defaultValue: true,
  });
}

export function timeoutSecondsProp() {
  return Property.Number({
    displayName: 'Timeout Seconds',
    description: 'Maximum seconds to wait for completion (default 180, max 900).',
    required: false,
  });
}

export function baseUrlProp() {
  return Property.ShortText({
    displayName: 'Base URL',
    description: 'Optional Lusor API base URL. Defaults to https://api.lusor.ai.',
    required: false,
  });
}
