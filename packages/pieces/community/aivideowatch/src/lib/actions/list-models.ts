import { createAction, Property } from '@activepieces/pieces-framework';
import { fetchModelsDataset, fetchPricingDataset } from '../common/api';

export const listModelsAction = createAction({
  name: 'list_models',
  displayName: 'List All AI Video Models',
  description:
    'Retrieve canonical AI video models tracked on AIVideoWatch (including Seedance 2.5 and HappyWan / Wan 4.0) with live $/sec floors and 90-platform market summary.',
  props: {
    statusFilter: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Filter models by active or discontinued status.',
      required: false,
      defaultValue: 'active',
      options: {
        options: [
          { label: 'Active Only', value: 'active' },
          { label: 'All Models', value: 'all' },
          { label: 'Discontinued Only', value: 'discontinued' },
        ],
      },
    }),
    keyModelsOnly: Property.Checkbox({
      displayName: 'Key Models Only',
      description: 'Return only flagship models tracked on the main pricing index.',
      required: false,
      defaultValue: false,
    }),
    searchQuery: Property.ShortText({
      displayName: 'Search Filter',
      description: 'Optional filter by model name, slug, creator company, or family.',
      required: false,
    }),
    includeMarketSummary: Property.Checkbox({
      displayName: 'Include 90-Platform Market Summary',
      description: 'Also query pricing.json to include market medians and platform counts.',
      required: false,
      defaultValue: true,
    }),
  },
  async run({ propsValue }) {
    const statusFilter = propsValue.statusFilter ?? 'active';
    const keyModelsOnly = Boolean(propsValue.keyModelsOnly);
    const query = (propsValue.searchQuery ?? '').trim().toLowerCase();
    const includeSummary = propsValue.includeMarketSummary !== false;

    const [modelsData, pricingData] = await Promise.all([
      fetchModelsDataset(),
      includeSummary ? fetchPricingDataset() : Promise.resolve(null),
    ]);

    const models = modelsData.models
      .filter((m) => {
        if (statusFilter !== 'all' && m.status !== statusFilter) return false;
        if (keyModelsOnly && !m.isKeyModel) return false;
        if (query) {
          const hay = `${m.slug} ${m.name} ${m.creatorCompany} ${m.family}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      .map((m) => ({
        slug: m.slug,
        name: m.name,
        creatorCompany: m.creatorCompany,
        family: m.family,
        isKeyModel: m.isKeyModel,
        status: m.status,
        maxResolution: m.maxResolution,
        resolutions: m.resolutions,
        maxDurationSec: m.maxDurationSec,
        nativeAudio: m.nativeAudio,
        canonicalUrl: m.canonicalUrl,
        platformCount: m.platformCount,
        cheapestRetailPpsUsd: m.cheapestRetailPpsUsd,
        cheapestRetailToolName: m.cheapestRetailToolName,
        cheapestApiPpsUsd: m.cheapestApiPpsUsd,
        cheapestApiToolName: m.cheapestApiToolName,
        medianRetailPpsUsd: m.medianRetailPpsUsd,
        arbitrageSpreadMultiple: m.arbitrageSpreadMultiple,
      }));

    return {
      source: modelsData.meta.attribution,
      lastVerifiedAt: modelsData.meta.lastVerifiedAt,
      modelCount: models.length,
      marketSummary: pricingData
        ? {
            totalPlatforms: pricingData.meta.toolCount,
            activePlatforms: pricingData.meta.activeToolCount,
            ...pricingData.marketSummary,
          }
        : null,
      models,
    };
  },
});