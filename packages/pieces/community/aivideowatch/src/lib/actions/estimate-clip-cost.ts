import { createAction, Property } from '@activepieces/pieces-framework';
import {
  collectNormalizedOffers,
  fetchModelsDataset,
  findModelByQuery,
  roundUsd,
} from '../common/api';

export const estimateClipCostAction = createAction({
  name: 'estimate_clip_cost',
  displayName: 'Estimate Clip Cost',
  description:
    'Calculate exact USD clip cost across verified AIVideoWatch providers for a model, duration, clip count, and resolution.',
  props: {
    modelSlug: Property.ShortText({
      displayName: 'Model Slug or Name',
      description: 'Canonical model slug or name (e.g. seedance-2-5, happywan, wan-3-0).',
      required: true,
      defaultValue: 'seedance-2-5',
    }),
    durationSeconds: Property.Number({
      displayName: 'Clip Duration (Seconds)',
      description: 'Duration of each generated video clip in seconds.',
      required: true,
      defaultValue: 10,
    }),
    clipCount: Property.Number({
      displayName: 'Clip Count',
      description: 'Total number of clips to estimate.',
      required: false,
      defaultValue: 1,
    }),
    resolution: Property.StaticDropdown({
      displayName: 'Resolution',
      description: 'Desired output resolution (falls back to all resolutions if none match).',
      required: false,
      defaultValue: '1080p',
      options: {
        options: [
          { label: '1080p', value: '1080p' },
          { label: '720p', value: '720p' },
          { label: '480p', value: '480p' },
          { label: '4K', value: '4k' },
          { label: 'Any Resolution', value: 'any' },
        ],
      },
    }),
    offerType: Property.StaticDropdown({
      displayName: 'Offer Type',
      description: 'Include retail subscriptions, pay-per-second APIs, or both.',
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
    limit: Property.Number({
      displayName: 'Max Estimates',
      description: 'Maximum number of platform estimates to return.',
      required: false,
      defaultValue: 10,
    }),
  },
  async run({ propsValue }) {
    const dataset = await fetchModelsDataset();
    const model = findModelByQuery(dataset.models, propsValue.modelSlug);
    if (!model) {
      throw new Error(`Model "${propsValue.modelSlug}" not found on AIVideoWatch.`);
    }

    const durationSeconds = Math.max(1, propsValue.durationSeconds);
    const clipCount = Math.max(1, propsValue.clipCount ?? 1);
    const totalSeconds = durationSeconds * clipCount;
    const resolution = propsValue.resolution ?? '1080p';
    const offerType = (propsValue.offerType as 'all' | 'retail' | 'api') ?? 'all';
    const limit = Math.max(1, Math.min(50, propsValue.limit ?? 10));

    let offers = collectNormalizedOffers(model, offerType, resolution, false);
    let fallbackUsed = false;
    if (offers.length === 0 && resolution !== 'any') {
      offers = collectNormalizedOffers(model, offerType, 'any', false);
      fallbackUsed = offers.length > 0;
    }

    const estimates = offers.slice(0, limit).map((o) => {
      const estimatedClipCostUsd = roundUsd(o.pricePerSecondUsd * durationSeconds);
      const estimatedTotalCostUsd = roundUsd(o.pricePerSecondUsd * totalSeconds);
      const medianTotalUsd =
        model.medianRetailPpsUsd != null ? roundUsd(model.medianRetailPpsUsd * totalSeconds) : null;
      return {
        ...o,
        estimatedClipCostUsd,
        estimatedTotalCostUsd,
        savingsVsMedianUsd:
          medianTotalUsd != null ? roundUsd(Math.max(0, medianTotalUsd - estimatedTotalCostUsd)) : null,
        antiDeceptionWarning: o.isEntryTierLocked
          ? 'Entry-tier lock detected: headline plan does not unlock this model.'
          : null,
      };
    });

    return {
      source: dataset.meta.attribution,
      lastVerifiedAt: dataset.meta.lastVerifiedAt,
      modelSlug: model.slug,
      modelName: model.name,
      canonicalUrl: model.canonicalUrl,
      inputs: {
        durationSeconds,
        clipCount,
        totalSeconds,
        resolution,
        offerType,
        fallbackUsed,
      },
      cheapestEstimate: estimates[0] ?? null,
      estimateCount: estimates.length,
      estimates,
      note:
        estimates.length === 0
          ? `No verified per-second offers are currently published for ${model.name}. Track live updates at ${model.canonicalUrl}.`
          : fallbackUsed
            ? `No exact "${resolution}" offers found for ${model.name}; showing lowest verified rates across available resolutions.`
            : null,
    };
  },
});