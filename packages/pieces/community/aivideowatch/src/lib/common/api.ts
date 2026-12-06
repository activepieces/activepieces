import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const AIVIDEOWATCH_API_BASE = 'https://aivideowatch.com/api/v1';

export interface RetailOffer {
  toolSlug: string;
  toolName: string;
  resolution: string;
  audio: string;
  headlineTier: string | null;
  creditsPerSecond: number | null;
  monthlyPriceUsd: number | null;
  monthlyCredits: number | null;
  pricePerSecondUsd: number;
  pricePer10sUsd: number;
  pricePerMinUsd: number;
  markupVsCheapestPct: number | null;
  isEntryTierLocked: boolean;
  lastVerifiedAt: string;
}

export interface ApiOffer {
  toolSlug: string;
  toolName: string;
  resolution: string;
  audio: string;
  costPerSecondUsd: number;
  costPer10sUsd: number;
  costPerMinUsd: number;
  billingUnit: string | null;
  markupVsCheapestPct: number | null;
  lastVerifiedAt: string;
}

export interface ModelRecord {
  slug: string;
  name: string;
  modelNorm: string;
  creatorCompany: string;
  family: string;
  isKeyModel: boolean;
  status: string;
  maxResolution: string | null;
  resolutions: string[];
  maxDurationSec: number | null;
  nativeAudio: boolean;
  releaseYear: number | null;
  canonicalUrl: string;
  platformCount: number;
  retailPlatformCount: number;
  apiPlatformCount: number;
  cheapestRetailPpsUsd: number | null;
  cheapestRetailPerMinUsd: number | null;
  cheapestRetailToolSlug: string | null;
  cheapestRetailToolName: string | null;
  medianRetailPpsUsd: number | null;
  maxRetailPpsUsd: number | null;
  cheapestApiPpsUsd: number | null;
  cheapestApiPerMinUsd: number | null;
  cheapestApiToolSlug: string | null;
  cheapestApiToolName: string | null;
  arbitrageSpreadMultiple: number | null;
  spreadPct: number | null;
  retailOffers: RetailOffer[];
  apiOffers: ApiOffer[];
}

export interface ModelsResponse {
  meta: {
    name: string;
    version: string;
    license: string;
    attribution: string;
    lastVerifiedAt: string;
    modelCount: number;
    generatedAt: string;
  };
  models: ModelRecord[];
}

export interface ToolRecord {
  slug: string;
  name: string;
  company: string;
  categorySlug: string;
  categoryName: string;
  status: string;
  canonicalUrl: string;
  websiteUrl: string;
  pricingUrl: string;
  verifiedAt: string;
  billingModel: string;
  hasFreeTier: boolean;
  entryPaidTierName: string | null;
  entryPaidMonthlyUsd: number | null;
  hasEntryTierLock: boolean;
  entryTierLockSummary: string | null;
  effectiveCostPerSec720pUsd: number | null;
  effectiveCostPerSec1080pUsd: number | null;
  effectiveCostPerSec4kUsd: number | null;
  apiAvailable: boolean;
  apiMinCostPerSecUsd: number | null;
  api1080pCostPerSecUsd: number | null;
  valueScore: number | null;
  watermarkPaidTier: string;
  commercialRightsPaid: boolean;
  modelsHostedCount: number;
  verdictBluf: string | null;
}

export interface PricingResponse {
  meta: {
    name: string;
    version: string;
    attribution: string;
    methodologyUrl: string;
    lastVerifiedAt: string;
    toolCount: number;
    activeToolCount: number;
    modelCount: number;
    planCount: number;
  };
  marketSummary: {
    median1080pPerSecUsd: number | null;
    medianApi1080pPerSecUsd: number | null;
    cheapest1080p: { slug: string; name: string; costPerSec: number; costPerMin: number } | null;
    cheapestApi: { slug: string; name: string; costPerSec: number; costPerMin: number } | null;
  };
  tools: ToolRecord[];
}

export interface NormalizedOffer {
  offerType: 'retail' | 'api';
  toolSlug: string;
  toolName: string;
  resolution: string;
  audio: string;
  pricePerSecondUsd: number;
  pricePer10sUsd: number;
  pricePerMinUsd: number;
  markupVsCheapestPct: number | null;
  headlineTier?: string | null;
  billingUnit?: string | null;
  isEntryTierLocked: boolean;
  lastVerifiedAt: string;
}

export async function fetchModelsDataset(): Promise<ModelsResponse> {
  const res = await httpClient.sendRequest<ModelsResponse>({
    method: HttpMethod.GET,
    url: `${AIVIDEOWATCH_API_BASE}/models.json`,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'activepieces-piece-aivideowatch/0.1.0 (+https://aivideowatch.com)',
    },
  });
  return res.body;
}

export async function fetchPricingDataset(): Promise<PricingResponse> {
  const res = await httpClient.sendRequest<PricingResponse>({
    method: HttpMethod.GET,
    url: `${AIVIDEOWATCH_API_BASE}/pricing.json`,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'activepieces-piece-aivideowatch/0.1.0 (+https://aivideowatch.com)',
    },
  });
  return res.body;
}

export function findModelByQuery(models: ModelRecord[], query: string): ModelRecord | undefined {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return undefined;
  return (
    models.find((m) => m.slug.toLowerCase() === normalized) ||
    models.find((m) => m.name.toLowerCase() === normalized) ||
    models.find(
      (m) =>
        m.slug.toLowerCase().includes(normalized) ||
        m.name.toLowerCase().includes(normalized) ||
        m.modelNorm.toLowerCase().includes(normalized),
    )
  );
}

export function collectNormalizedOffers(
  model: ModelRecord,
  offerType: 'all' | 'retail' | 'api',
  resolution: string,
  excludeEntryTierLocks = false,
): NormalizedOffer[] {
  const resNorm = resolution.trim().toLowerCase();
  const offers: NormalizedOffer[] = [];

  if (offerType === 'all' || offerType === 'retail') {
    for (const r of model.retailOffers ?? []) {
      offers.push({
        offerType: 'retail',
        toolSlug: r.toolSlug,
        toolName: r.toolName,
        resolution: r.resolution,
        audio: r.audio,
        pricePerSecondUsd: r.pricePerSecondUsd,
        pricePer10sUsd: r.pricePer10sUsd,
        pricePerMinUsd: r.pricePerMinUsd,
        markupVsCheapestPct: r.markupVsCheapestPct,
        headlineTier: r.headlineTier,
        isEntryTierLocked: r.isEntryTierLocked,
        lastVerifiedAt: r.lastVerifiedAt,
      });
    }
  }

  if (offerType === 'all' || offerType === 'api') {
    for (const a of model.apiOffers ?? []) {
      offers.push({
        offerType: 'api',
        toolSlug: a.toolSlug,
        toolName: a.toolName,
        resolution: a.resolution,
        audio: a.audio,
        pricePerSecondUsd: a.costPerSecondUsd,
        pricePer10sUsd: a.costPer10sUsd,
        pricePerMinUsd: a.costPerMinUsd,
        markupVsCheapestPct: a.markupVsCheapestPct,
        billingUnit: a.billingUnit,
        isEntryTierLocked: false,
        lastVerifiedAt: a.lastVerifiedAt,
      });
    }
  }

  return offers
    .filter((o) => {
      if (resNorm && resNorm !== 'any' && o.resolution.toLowerCase() !== resNorm) {
        return false;
      }
      if (excludeEntryTierLocks && o.isEntryTierLocked) {
        return false;
      }
      return Number.isFinite(o.pricePerSecondUsd);
    })
    .sort((a, b) => a.pricePerSecondUsd - b.pricePerSecondUsd);
}

export function roundUsd(value: number): number {
  return Math.round(value * 10000) / 10000;
}
