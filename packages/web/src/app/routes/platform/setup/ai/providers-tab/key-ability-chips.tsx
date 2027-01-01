import {
  AI_PROVIDER_CAPABILITIES,
  AIProviderName,
  AiProviderToolConfig,
  aiProviderUtils,
  AIProviderWithoutSensitiveData,
  AiToolCapability,
  AiToolConfigWithoutSensitiveData,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Database, Globe, Image, LucideIcon, Star } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export function KeyAbilityChips({
  abilities,
  defaults = [],
}: {
  abilities: KeyAbility[];
  defaults?: KeyAbility[];
}) {
  if (abilities.length === 0) {
    return null;
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {abilityCatalog()
        .filter(({ ability }) => abilities.includes(ability))
        .map(({ ability, icon: Icon, label, tooltip }) => (
          <Tooltip key={ability}>
            <TooltipTrigger asChild>
              <Badge
                variant="outline"
                className="gap-1 font-normal text-gray-11"
                data-testid="ai-provider-key-ability"
              >
                <Icon className="size-3" />
                {label}
                {defaults.includes(ability) && (
                  <Star
                    className="size-3 fill-current text-warning-11"
                    aria-label={t('Default')}
                  />
                )}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {defaults.includes(ability)
                ? t('Default for {job}', { job: label })
                : tooltip}
            </TooltipContent>
          </Tooltip>
        ))}
    </span>
  );
}

function ofProvider(provider: AIProviderName): KeyAbility[] {
  const capabilities = AI_PROVIDER_CAPABILITIES[provider];
  const has: Record<KeyAbility, boolean> = {
    webSearch: capabilities.webSearch !== undefined,
    images: capabilities.supportsImageGeneration,
    embeddings: capabilities.supportsEmbedding,
  };
  return KEY_ABILITIES.filter((ability) => has[ability]);
}

function of(config: AIProviderWithoutSensitiveData): KeyAbility[] {
  const has: Record<KeyAbility, boolean> = {
    webSearch: true,
    images: allowsDefaultImageModel(config),
    embeddings: aiProviderUtils.embeddingModelIds(config).length > 0,
  };
  return ofProvider(config.provider).filter((ability) => has[ability]);
}

function allowsDefaultImageModel(
  config: AIProviderWithoutSensitiveData,
): boolean {
  const defaultImageModel =
    AI_PROVIDER_CAPABILITIES[config.provider].defaultImageModel;
  if (config.modelScope !== 'selected') {
    return true;
  }
  if (defaultImageModel === undefined) {
    return false;
  }
  const versionAt = defaultImageModel.search(/\d/);
  const family =
    versionAt === -1
      ? defaultImageModel
      : defaultImageModel.slice(0, versionAt);
  return config.modelIds.some((id) => id.startsWith(family));
}

function abilityCatalog(): {
  ability: KeyAbility;
  icon: LucideIcon;
  label: string;
  tooltip: string;
}[] {
  return [
    {
      ability: 'webSearch',
      icon: Globe,
      label: t('Web search'),
      tooltip: t('Chat and agents on this key can search the web'),
    },
    {
      ability: 'images',
      icon: Image,
      label: t('Images'),
      tooltip: t('This key can make images'),
    },
    {
      ability: 'embeddings',
      icon: Database,
      label: t('Embeddings'),
      tooltip: t('Knowledge bases can index files with this key'),
    },
  ];
}

function defaultsOf({
  keyId,
  toolConfigs,
}: {
  keyId: string;
  toolConfigs: AiToolConfigWithoutSensitiveData[];
}): KeyDefault[] {
  return toolConfigs.flatMap((config) => {
    const choice = AiProviderToolConfig.safeParse(config.config);
    const ability = ABILITY_OF_JOB[config.capability];
    const isThisKeysDefault =
      config.isDefault &&
      config.enabled &&
      choice.success &&
      choice.data.aiProviderId === keyId;
    return isThisKeysDefault && ability !== undefined && choice.success
      ? [{ ability, modelId: choice.data.modelId }]
      : [];
  });
}

const KEY_ABILITIES: KeyAbility[] = ['webSearch', 'images', 'embeddings'];

const ABILITY_OF_JOB: Partial<Record<AiToolCapability, KeyAbility>> = {
  [AiToolCapability.WEB_SEARCH]: 'webSearch',
  [AiToolCapability.IMAGE_GENERATION]: 'images',
  [AiToolCapability.EMBEDDINGS]: 'embeddings',
};

export const keyAbilities = { of, ofProvider, defaultsOf };

export type KeyDefault = { ability: KeyAbility; modelId?: string };

export type KeyAbility = 'webSearch' | 'images' | 'embeddings';
