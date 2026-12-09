import { isNil } from '@activepieces/core-utils';
import {
  AI_PROVIDER_CAPABILITIES,
  aiProviderUtils,
  AI_TOOL_SERVICES,
  AIProviderWithoutSensitiveData,
  AiToolCapability,
  AiToolProvider,
  AiToolService,
  isAiToolService,
} from '@activepieces/shared';
import { t } from 'i18next';

export type AiToolProviderInfo = {
  id: AiToolProvider;
  name: string;
  description: string;
  signupUrl: string;
  logoUrl: string;
};

export type AiToolCapabilityInfo = {
  capability: AiToolCapability;
  name: string;
  description: string;
  providers: AiToolProviderInfo[];
};

const SERVICE_DISPLAY: Record<
  AiToolService,
  Pick<AiToolProviderInfo, 'description' | 'signupUrl' | 'logoUrl'>
> = {
  [AiToolProvider.TAVILY]: {
    description: t('Search API built for AI agents.'),
    signupUrl: 'https://app.tavily.com',
    logoUrl: 'https://cdn.activepieces.com/pieces/tavily.jpg',
  },
  [AiToolProvider.FIRECRAWL]: {
    description: t('Clean markdown extraction, handles JS-rendered pages.'),
    signupUrl: 'https://www.firecrawl.dev',
    logoUrl: 'https://cdn.activepieces.com/pieces/firecrawl.png',
  },
  [AiToolProvider.APIFY]: {
    description: t('Heavy-duty crawling and content extraction.'),
    signupUrl: 'https://console.apify.com',
    logoUrl: 'https://cdn.activepieces.com/pieces/apify.png',
  },
  [AiToolProvider.FAL]: {
    description: t(
      'One key for Flux, Ideogram, Recraft and more — the assistant picks the right model.',
    ),
    signupUrl: 'https://fal.ai/dashboard/keys',
    logoUrl: 'https://cdn.activepieces.com/pieces/fal-ai.png',
  },
  [AiToolProvider.SEARXNG]: {
    description: t('Your own self-hosted metasearch engine.'),
    signupUrl: 'https://docs.searxng.org/admin/installation.html',
    logoUrl: 'https://cdn.activepieces.com/pieces/searxng.png',
  },
};

export const AI_TOOL_CATALOG: AiToolCapabilityInfo[] = [
  {
    capability: AiToolCapability.WEB_SEARCH,
    name: t('Web Search'),
    description: t('Search the live web for current information.'),
    providers: servicesFor(AiToolCapability.WEB_SEARCH),
  },
  {
    capability: AiToolCapability.WEB_SCRAPING,
    name: t('Web Scraping'),
    description: t(
      'Read any web page as clean text, including JavaScript pages.',
    ),
    providers: servicesFor(AiToolCapability.WEB_SCRAPING),
  },
  {
    capability: AiToolCapability.IMAGE_GENERATION,
    name: t('Image Generation'),
    description: t('Create images, from photos to graphics with text.'),
    providers: servicesFor(AiToolCapability.IMAGE_GENERATION),
  },
  {
    capability: AiToolCapability.EMBEDDINGS,
    name: t('Embeddings'),
    description: t('Index knowledge-base files so agents can search them.'),
    providers: servicesFor(AiToolCapability.EMBEDDINGS),
  },
];

function servicesFor(capability: AiToolCapability): AiToolProviderInfo[] {
  return Object.values(AiToolProvider)
    .filter(isAiToolService)
    .filter((service) => AI_TOOL_SERVICES[service].capability === capability)
    .map((service) => ({
      id: service,
      name: AI_TOOL_SERVICES[service].name,
      ...SERVICE_DISPLAY[service],
    }));
}

function providerCovers({
  capability,
  provider,
}: {
  capability: AiToolCapability;
  provider: AIProviderWithoutSensitiveData;
}): boolean {
  const providerCapabilities = AI_PROVIDER_CAPABILITIES[provider.provider];
  switch (capability) {
    case AiToolCapability.WEB_SEARCH:
      return !isNil(providerCapabilities.webSearch);
    case AiToolCapability.IMAGE_GENERATION:
      return !isNil(providerCapabilities.defaultImageModel);
    case AiToolCapability.EMBEDDINGS:
      return aiProviderUtils.embeddingModelIds(provider).length > 0;
    case AiToolCapability.WEB_SCRAPING:
      return false;
  }
}

function eligibleProviders({
  capability,
  providers,
}: {
  capability: AiToolCapability;
  providers: AIProviderWithoutSensitiveData[];
}): AIProviderWithoutSensitiveData[] {
  return providers.filter(
    (provider) =>
      provider.projectScope === 'all' &&
      providerCovers({ capability, provider }),
  );
}

function servesByDefault({
  capability,
  provider,
}: {
  capability: AiToolCapability;
  provider: AIProviderWithoutSensitiveData;
}): boolean {
  const defaultImageModel =
    AI_PROVIDER_CAPABILITIES[provider.provider].defaultImageModel;
  const defaultModelAllowed =
    capability !== AiToolCapability.IMAGE_GENERATION ||
    provider.modelScope !== 'selected' ||
    (!isNil(defaultImageModel) &&
      provider.modelIds.includes(defaultImageModel));
  if (capability === AiToolCapability.EMBEDDINGS) {
    return providerCovers({ capability, provider });
  }
  return (
    eligibleProviders({ capability, providers: [provider] }).length > 0 &&
    defaultModelAllowed
  );
}

export const aiCapabilitySources = {
  eligibleProviders,
  servesByDefault,
};
