import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import {
  isRecord,
  lxmoneClient,
  readFiniteNumber,
  readNonEmptyString,
} from '../common/client';

export interface CatalogModelEntry {
  name: string;
  purpose: string | null;
  family: string | null;
  available: boolean;
  protocolId: string | null;
  description: string | null;
  pricingUsd: Record<string, unknown> | null;
  capabilities: Record<string, unknown> | null;
}

export const getPricingAction = createAction({
  name: 'get_pricing',
  requireAuth: false,
  classification: 'READ',
  displayName: 'Get Pricing',
  description:
    'Look up live model availability and USD pricing from the public lxmone.xyz model catalog (no API key required).',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches the public zero-auth GET /api/v1/docs/model-catalog?lang=en endpoint on lxmone.xyz to inspect live available models and USD pricing before invoking billable generation actions. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    purpose: Property.StaticDropdown({
      displayName: 'Category',
      description: 'Filter catalog models by purpose.',
      required: false,
      defaultValue: 'all',
      options: {
        options: [
          { label: 'All Categories', value: 'all' },
          { label: 'Video', value: 'video' },
          { label: 'Image', value: 'image' },
          { label: 'Audio / Speech', value: 'audio' },
          { label: 'Language', value: 'language' },
        ],
      },
    }),
    onlyAvailable: Property.Checkbox({
      displayName: 'Only Live Available Models',
      description: 'Include only models currently marked available: true.',
      required: false,
      defaultValue: true,
    }),
    modelFilter: Property.ShortText({
      displayName: 'Model Name Filter',
      description: 'Optional case-insensitive substring filter on model name.',
      required: false,
    }),
  },
  async run({ propsValue }) {
    const response = await lxmoneClient.request<unknown>({
      method: HttpMethod.GET,
      path: '/api/v1/docs/model-catalog',
      queryParams: { lang: 'en' },
      timeoutMs: 30_000,
    });

    const outer = isRecord(response.body) ? response.body : {};
    const payload = isRecord(outer['data']) ? outer['data'] : outer;
    const rawModels = Array.isArray(payload['models']) ? payload['models'] : [];

    const purposeFilter = (propsValue.purpose ?? 'all').toLowerCase();
    const onlyAvailable = propsValue.onlyAvailable ?? true;
    const nameFilter = propsValue.modelFilter?.trim().toLowerCase() ?? '';

    const models: CatalogModelEntry[] = [];
    for (const item of rawModels) {
      if (!isRecord(item)) {
        continue;
      }
      const name = readNonEmptyString(item['name']);
      if (!name) {
        continue;
      }
      const available = item['available'] === true;
      if (onlyAvailable && !available) {
        continue;
      }
      const purpose = readNonEmptyString(item['purpose']);
      if (
        purposeFilter !== 'all' &&
        (purpose ?? '').toLowerCase() !== purposeFilter
      ) {
        continue;
      }
      if (nameFilter.length > 0 && !name.toLowerCase().includes(nameFilter)) {
        continue;
      }

      models.push({
        name,
        purpose,
        family: readNonEmptyString(item['family']),
        available,
        protocolId: readNonEmptyString(item['protocol_id']),
        description:
          readNonEmptyString(item['description_en']) ??
          readNonEmptyString(item['description']),
        pricingUsd: isRecord(item['pricing_usd']) ? item['pricing_usd'] : null,
        capabilities: isRecord(item['capabilities'])
          ? item['capabilities']
          : null,
      });
    }

    return {
      generatedAt: readNonEmptyString(payload['generated_at']),
      refreshAfterSeconds: readFiniteNumber(payload['refresh_after_seconds']),
      totalCount: models.length,
      models,
    };
  },
});
