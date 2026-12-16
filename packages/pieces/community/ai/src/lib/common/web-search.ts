import {
  InputPropertyMap,
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';
import { spreadIfDefined, AIProviderName, getEffectiveProviderAndModel, tryCatch } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

function buildWebSearchOptionsProps(provider: string, params?: { showIncludeSources?: boolean }): InputPropertyMap {
  const showIncludeSources = params?.showIncludeSources ?? true;
  const isOpenRouterProvider =
    provider === AIProviderName.OPENROUTER ||
    provider === AIProviderName.ACTIVEPIECES;
  const supportsToolBasedWebSearch =
    provider === AIProviderName.OPENAI ||
    provider === AIProviderName.ANTHROPIC ||
    provider === AIProviderName.GOOGLE;

  let options: InputPropertyMap = {
    maxUses: Property.Number({
      displayName: 'Max Web Search Uses',
      required: false,
      defaultValue: 5,
      description: isOpenRouterProvider
        ? 'How many search results to fetch, from 1 to 10.'
        : 'Maximum number of web searches for one answer.',
    }),
  };

  if (supportsToolBasedWebSearch && showIncludeSources) {
    options = {
      ...options,
      includeSources: Property.Checkbox({
        displayName: 'Include Sources',
        description:
          'Returns text and sources as separate fields instead of plain text.',
        required: false,
        defaultValue: false,
      }),
    };
  }

  const userLocationOptions = {
    userLocationCity: Property.ShortText({
      displayName: 'User Location - City',
      required: false,
      description:
        'City to localize search results to.',
      placeholder: 'San Francisco',
    }),
    userLocationRegion: Property.ShortText({
      displayName: 'User Location - Region',
      required: false,
      description:
        'Region or state to localize search results to.',
      placeholder: 'California',
    }),
    userLocationCountry: Property.ShortText({
      displayName: 'User Location - Country',
      required: false,
      description:
        'Two-letter country code to localize search results to.',
      placeholder: 'US',
    }),
    userLocationTimezone: Property.ShortText({
      displayName: 'User Location - Timezone',
      required: false,
      description:
        'IANA time zone to localize search results to.',
      placeholder: 'America/Los_Angeles',
    }),
  };

  if (provider === AIProviderName.ANTHROPIC) {
    options = {
      ...options,
      allowedDomains: Property.Array({
        displayName: 'Allowed Domains',
        required: false,
        description:
          'Search only these domains, without http://. Subdomains count too.',
        properties: {
          domain: Property.ShortText({
            displayName: 'Domain',
            required: true,
            placeholder: 'example.com',
          }),
        },
      }),
      blockedDomains: Property.Array({
        displayName: 'Blocked Domains',
        required: false,
        description:
          'Never search these domains. Ignored when Allowed Domains is set.',
        properties: {
          domain: Property.ShortText({
            displayName: 'Domain',
            required: true,
            placeholder: 'example.com',
          }),
        },
      }),
      ...userLocationOptions,
    };
  }

  if (provider === AIProviderName.OPENAI) {
    options = {
      ...options,
      searchContextSize: Property.StaticDropdown({
        displayName: 'Search Context Size',
        required: false,
        defaultValue: 'medium',
        options: {
          options: [
            { label: 'Low', value: 'low' },
            { label: 'Medium', value: 'medium' },
            { label: 'High', value: 'high' },
          ],
        },
        description:
          'How much search content the AI reads. Higher is slower and costs more.',
      }),
      ...userLocationOptions,
    };
  }

  return options;
}

function buildSourceSearchOptionsProps(params?: { showIncludeSources?: boolean }): InputPropertyMap {
  return {
    maxUses: Property.Number({
      displayName: 'Max Web Search Uses',
      required: false,
      defaultValue: 5,
      description: 'Maximum number of web searches for one answer.',
    }),
    ...((params?.showIncludeSources ?? true) ? {
      includeSources: Property.Checkbox({
        displayName: 'Include Sources',
        description: 'Returns text and sources as separate fields instead of plain text.',
        required: false,
        defaultValue: false,
      }),
    } : {}),
  };
}

export function buildSearchWithProperty() {
  return Property.Dropdown({
    auth: PieceAuth.None(),
    displayName: 'Search With',
    description: 'Where the web search runs. Platform default uses what your admin picked.',
    required: false,
    defaultValue: SEARCH_WITH_DEFAULT,
    refreshers: ['webSearch'],
    options: async (propsValue, ctx) => {
      if (propsValue['webSearch'] !== true) {
        return { disabled: true, options: [], placeholder: 'Turn on Web Search first' };
      }
      const { data, error } = await tryCatch(() => httpClient.sendRequest<{ value: string; label: string }[]>({
        method: HttpMethod.GET,
        url: `${ctx.server.apiUrl}v1/ai-tools/search-sources`,
        headers: { Authorization: `Bearer ${ctx.server.token}` },
      }));
      if (error) {
        return { disabled: true, options: [], placeholder: 'Could not load search sources' };
      }
      return { disabled: false, options: data.body };
    },
  });
}

export function searchesThroughSource(searchWith: unknown): boolean {
  return typeof searchWith === 'string' && searchWith !== SEARCH_WITH_MODEL;
}

export function buildWebSearchOptionsProperty(
  getProviderAndModel: (propsValue: Record<string, unknown>) => { provider: string | undefined, model: string | undefined },
  refreshers: string[],
  params?: { showIncludeSources?: boolean },
) {
  return Property.DynamicProperties({
    displayName: 'Web Search Options',
    required: false,
    auth: PieceAuth.None(),
    refreshers,
    props: async (propsValue) => {
      const webSearchEnabled = propsValue['webSearch'] as unknown as boolean;
      if (!webSearchEnabled) {
        return {};
      }
      if (searchesThroughSource(propsValue['searchWith'])) {
        return buildSourceSearchOptionsProps(params);
      }
      const { provider, model } = getProviderAndModel(propsValue);
      if (!provider) {
        return buildWebSearchOptionsProps('', params);
      }
      const { provider: effectiveProvider } = getEffectiveProviderAndModel({ provider, model });
      return buildWebSearchOptionsProps(effectiveProvider ?? provider, params);
    },
  });
}

export function usesNativeWebSearchTools({ provider, model }: { provider: string; model: string | undefined }): boolean {
  const { provider: effectiveProvider } = getEffectiveProviderAndModel({ provider, model });
  return NATIVE_WEB_SEARCH_PROVIDERS.has(effectiveProvider ?? provider);
}

export function sanitizeWebSearchOptions(saved: unknown): Record<string, unknown> {
  if (saved === null || typeof saved !== 'object') {
    return {};
  }
  const options = saved as Record<string, unknown>;
  return {
    ...spreadIfDefined('maxUses', asNumber(options['maxUses'])),
    ...spreadIfDefined('includeSources', asBoolean(options['includeSources'])),
    ...spreadIfDefined('userLocationCity', asText(options['userLocationCity'])),
    ...spreadIfDefined('userLocationRegion', asText(options['userLocationRegion'])),
    ...spreadIfDefined('userLocationCountry', asText(options['userLocationCountry'])),
    ...spreadIfDefined('userLocationTimezone', asText(options['userLocationTimezone'])),
    ...spreadIfDefined('allowedDomains', asDomainList(options['allowedDomains'])),
    ...spreadIfDefined('blockedDomains', asDomainList(options['blockedDomains'])),
    ...spreadIfDefined('searchContextSize', asSearchContextSize(options['searchContextSize'])),
  };
}

function asNumber(value: unknown): number | undefined {
  const parsed = Number(value);
  return typeof value === 'boolean' || value === null || value === '' || value === undefined || Number.isNaN(parsed)
    ? undefined
    : parsed;
}

function asBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  if (value === 'true' || value === 'false') {
    return value === 'true';
  }
  return undefined;
}

function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function asDomainList(value: unknown): { domain: string }[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const domains = value.flatMap((entry) => {
    if (typeof entry === 'string') {
      return [{ domain: entry }];
    }
    const domain = entry && typeof entry === 'object' ? (entry as Record<string, unknown>)['domain'] : undefined;
    return typeof domain === 'string' ? [{ domain }] : [];
  });
  return domains.length === 0 ? undefined : domains;
}

function asSearchContextSize(value: unknown): 'low' | 'medium' | 'high' | undefined {
  return value === 'low' || value === 'medium' || value === 'high' ? value : undefined;
}

const NATIVE_WEB_SEARCH_PROVIDERS: ReadonlySet<string> = new Set([
  AIProviderName.OPENAI,
  AIProviderName.ANTHROPIC,
  AIProviderName.GOOGLE,
]);

const SEARCH_WITH_DEFAULT = 'default';
const SEARCH_WITH_MODEL = 'model';
