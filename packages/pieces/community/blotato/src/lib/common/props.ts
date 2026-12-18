import { InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth, BlotatoAuthValue } from './auth';
import { blotatoApiCall } from './client';
import {
  BlotatoAccount,
  BlotatoSubaccount,
  DESTINATION_PLATFORMS,
  PLATFORM_LABELS,
  PLATFORM_TARGET_FIELDS,
  PlatformFieldSpec,
} from './platforms';

export async function fetchConnectedAccounts(
  auth: BlotatoAuthValue,
): Promise<BlotatoAccount[]> {
  const response = await blotatoApiCall<{ items: BlotatoAccount[] }>({
    auth,
    method: HttpMethod.GET,
    path: '/users/me/accounts',
  });
  return Array.isArray(response.body?.items) ? response.body.items : [];
}

export async function fetchDestinationsForAccount(
  auth: BlotatoAuthValue,
  account: BlotatoAccount,
): Promise<BlotatoSubaccount[]> {
  if (!DESTINATION_PLATFORMS.has(account.platform)) {
    return [];
  }
  const response =
    account.platform === 'pinterest'
      ? await blotatoApiCall<{ items: BlotatoSubaccount[] }>({
          auth,
          method: HttpMethod.GET,
          path: '/social/pinterest/boards',
          queryParams: { accountId: String(account.id) },
        })
      : await blotatoApiCall<{ items: BlotatoSubaccount[] }>({
          auth,
          method: HttpMethod.GET,
          path: `/users/me/accounts/${encodeURIComponent(String(account.id))}/subaccounts`,
        });
  return Array.isArray(response.body?.items) ? response.body.items : [];
}

export function accountDropdown(options?: {
  displayName?: string;
  description?: string;
  required?: boolean;
  platformFilter?: string;
}) {
  return Property.Dropdown({
    auth: blotatoAuth,
    displayName: options?.displayName ?? 'Social Account',
    description:
      options?.description ?? 'Select a connected Blotato social account.',
    required: options?.required ?? true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Blotato account first',
        };
      }
      const accounts = await fetchConnectedAccounts(auth);
      const filtered = options?.platformFilter
        ? accounts.filter((a) => a.platform === options.platformFilter)
        : accounts;
      return {
        disabled: false,
        options: filtered.map((account) => {
          const platformName =
            PLATFORM_LABELS[account.platform] ?? account.platform;
          const handle = account.username || account.fullname || account.id;
          return {
            label: `${platformName} — ${handle}`,
            value: String(account.id),
          };
        }),
      };
    },
  });
}

function fieldToProperty(
  spec: PlatformFieldSpec,
  destinationOptions?: Array<{ label: string; value: string }>,
) {
  if (spec.type === 'boolean') {
    return Property.Checkbox({
      displayName: spec.label,
      description: spec.description,
      required: Boolean(spec.required),
    });
  }
  if (spec.type === 'dropdown' && spec.choices) {
    return Property.StaticDropdown({
      displayName: spec.label,
      description: spec.description,
      required: Boolean(spec.required),
      options: {
        disabled: false,
        options: spec.choices,
      },
    });
  }
  if (spec.type === 'destination' && destinationOptions && destinationOptions.length > 0) {
    return Property.StaticDropdown({
      displayName: spec.label,
      description: spec.description,
      required: Boolean(spec.required),
      options: {
        disabled: false,
        options: destinationOptions,
      },
    });
  }
  return Property.ShortText({
    displayName: spec.label,
    description: spec.description,
    required: Boolean(spec.required),
  });
}

export const platformTargetProperties = Property.DynamicProperties({
  auth: blotatoAuth,
  displayName: 'Platform Settings',
  description:
    'Destination and platform-specific publishing fields for the selected social account.',
  required: false,
  refreshers: ['accountId'],
  props: async (propsValue) => {
    const auth = propsValue.auth;
    const accountId = propsValue['accountId'];
    if (!auth || !accountId) {
      return {};
    }
    const accounts = await fetchConnectedAccounts(auth);
    const account = accounts.find((a) => String(a.id) === String(accountId));
    if (!account) {
      return {};
    }
    const specs = PLATFORM_TARGET_FIELDS[account.platform] ?? [];
    if (specs.length === 0) {
      return {};
    }
    let destinationOptions: Array<{ label: string; value: string }> | undefined;
    if (specs.some((s) => s.type === 'destination')) {
      try {
        const items = await fetchDestinationsForAccount(auth, account);
        destinationOptions = items.map((item) => ({
          label: item.name || String(item.id),
          value: String(item.id),
        }));
      } catch {
        destinationOptions = undefined;
      }
    }
    const props: InputPropertyMap = {};
    for (const spec of specs) {
      props[spec.key] = fieldToProperty(spec, destinationOptions);
    }
    return props;
  },
});

export const PLATFORM_FILTER_OPTIONS = Object.entries(PLATFORM_LABELS).map(
  ([value, label]) => ({ label, value }),
);
