import { createAction, Property } from '@activepieces/pieces-framework';
import {
  collectNormalizedOffers,
  fetchModelsDataset,
  findModelByQuery,
} from '../common/api';

export const getCheapestPlatformsAction = createAction({
  name: 'get_cheapest_platforms',
  displayName: 'Get Cheapest Platforms for Model',
  description:
    'Find the lowest verified $/sec retail and API providers for an AI video model such as Seedance 2.5 or HappyWan (Wan 4.0).',
  props: {
    modelSlug: Property.ShortText({
      displayName: 'Model Slug or Name',
      description:
        'Canonical AIVideoWatch model slug or name (e.g. seedance-2-5, happywan, wan-3-0, magi-2).',
      required: true,
      defaultValue: 'seedance-2-5',
    }),
    offerType: Property.StaticDropdown({
      displayName: 'Offer Type',
      description: 'Filter by retail subscription tiers, pay-per-second APIs, or both.',
      required: false,
      defaultValue: 'all',
      options: {
        options: [
          { label: 'All (Retail + API)', value: 'all' },
          { label: 'Retail Subscriptions Only', value: 'retail' },
          { label: 'Pay-Per-Second APIs Only', value: 'api' },
        ],
      },
    }),
    resolution: Property.StaticDropdown({
      displayName: 'Resolution',
      description: 'Filter verified offers by output resolution.',
      required: false,
      defaultValue: 'any',
      options: {
        options: [
          { label: 'Any Resolution', value: 'any' },
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
          { label: '4K', value: '4k' },
        ],
      },
    }),
    excludeEntryTierLocks: Property.Checkbox({
      displayName: 'Exclude Entry-Tier Locked Offers',
      description:
        'Hide offers flagged by AIVideoWatch anti-deception audits for locking flagship models behind higher tiers.',
      required: false,
      defaultValue: false,
    }),
    limit: Property.Number({
      displayName: 'Max Offers',
      description: 'Maximum number of cheapest offers to return (1-50).',
      required: false,
      defaultValue: 10,
    }),
  },
  async run({ propsValue }) {
    const dataset = await fetchModelsDataset();
    const model = findModelByQuery(dataset.models, propsValue.modelSlug);
    if (!model) {
      const slugs = dataset.models.map((m) => m.slug).join(', ');
      throw new Error(
        `Model "${propsValue.modelSlug}" not found on AIVideoWatch. Available slugs: ${slugs}`,
      );
    }

    const offerType = (propsValue.offerType as 'all' | 'retail' | 'api') ?? 'all';
    const resolution = propsValue.resolution ?? 'any';
    const excludeLocked = Boolean(propsValue.excludeEntryTierLocks);
    const limit = Math.max(1, Math.min(50, propsValue.limit ?? 10));

    const offers = collectNormalizedOffers(model, offerType, resolution, excludeLocked).slice(
      0,
      limit,
    );

    return {
      source: dataset.meta.attribution,
      lastVerifiedAt: dataset.meta.lastVerifiedAt,
      model: {
        slug: model.slug,
        name: model.name,
        creatorCompany: model.creatorCompany,
        status: model.status,
        maxResolution: model.maxResolution,
        nativeAudio: model.nativeAudio,
        canonicalUrl: model.canonicalUrl,
        platformCount: model.platformCount,
        cheapestRetailPpsUsd: model.cheapestRetailPpsUsd,
        cheapestApiPpsUsd: model.cheapestApiPpsUsd,
        arbitrageSpreadMultiple: model.arbitrageSpreadMultiple,
      },
      cheapestOffer: offers[0] ?? null,
      offerCount: offers.length,
      offers,
      note:
        offers.length === 0
          ? `No verified offers currently match ${model.name} (${resolution}). Track live updates at ${model.canonicalUrl}.`
          : null,
    };
  },
});
