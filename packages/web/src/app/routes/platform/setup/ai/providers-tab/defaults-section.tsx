import { AIProviderName, isNil } from '@activepieces/core-utils';
import {
  AiProviderToolConfig,
  AIProviderWithoutSensitiveData,
  ApEdition,
  ApFlagId,
  AiToolCapability,
  AiToolConfigWithoutSensitiveData,
  PlatformModelTier,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Database, Globe, Image, Info, LucideIcon, Search } from 'lucide-react';

import { SettingsPanel, SettingsRow } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { aiToolConfigQueries } from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { AiCapabilityDialog } from '../../ai-capabilities/ai-capability-dialog';
import {
  AI_TOOL_CATALOG,
  aiCapabilitySources,
  AiToolCapabilityInfo,
} from '../../ai-capabilities/catalog';

import { DefaultChatModelRow } from './default-chat-model-row';

export function DefaultsSection({
  showChat,
  configs,
  tiers,
  projectIds,
}: {
  showChat: boolean;
  configs: AIProviderWithoutSensitiveData[];
  tiers: PlatformModelTier[];
  projectIds: string[];
}) {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const jobs = forEdition(edition);
  const {
    data: toolConfigs = [],
    isLoadingError,
    refetch,
  } = aiToolConfigQueries.useAiToolConfigs();

  return (
    <SettingsPanel
      flush
      title={t('Defaults')}
      meta={
        <Tooltip>
          <TooltipTrigger asChild>
            <Info
              className="size-4 text-gray-11"
              aria-label={t('About defaults')}
            />
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {t(
              "Picked first in chat, agents and flows. Builders can switch. Auto uses your chat key's own ability.",
            )}
          </TooltipContent>
        </Tooltip>
      }
    >
      {showChat && (
        <DefaultChatModelRow
          configs={configs}
          tiers={tiers}
          projectIds={projectIds}
        />
      )}
      {isLoadingError ? (
        <SettingsRow title={t('Jobs')}>
          <DataFetchErrorState
            variant="inline"
            entity={t('defaults')}
            onRetry={refetch}
          />
        </SettingsRow>
      ) : (
        jobs.map((capability) => {
          const capabilityInfo = AI_TOOL_CATALOG.find(
            (info) => info.capability === capability,
          );
          if (isNil(capabilityInfo)) {
            return null;
          }
          const saved = toolConfigs.filter(
            (config) => config.capability === capability,
          );
          return (
            <JobRow
              key={capability}
              capabilityInfo={capabilityInfo}
              defaultConfig={saved.find((config) => config.isDefault)}
              savedConfigs={saved}
              providers={configs}
              onSaved={() => refetch()}
            />
          );
        })
      )}
    </SettingsPanel>
  );
}

function JobRow({
  capabilityInfo,
  defaultConfig,
  savedConfigs,
  providers,
  onSaved,
}: {
  capabilityInfo: AiToolCapabilityInfo;
  defaultConfig: AiToolConfigWithoutSensitiveData | undefined;
  savedConfigs: AiToolConfigWithoutSensitiveData[];
  providers: AIProviderWithoutSensitiveData[];
  onSaved: () => void;
}) {
  const capability = capabilityInfo.capability;
  const Icon = JOB_ICON[capability];
  const source = sourceLabel({ capability, defaultConfig, providers });
  const slug = capability.toLowerCase().replaceAll('_', '-');
  return (
    <SettingsRow
      icon={<Icon />}
      title={capabilityInfo.name}
      description={usedByOf(capability)}
      data-testid={`ai-default-row-${slug}`}
    >
      <TextWithTooltip tooltipMessage={source}>
        <span
          className="max-w-64 truncate text-sm text-gray-11"
          data-testid="ai-default-source"
        >
          {source}
        </span>
      </TextWithTooltip>
      <AiCapabilityDialog
        capabilityInfo={capabilityInfo}
        existingConfig={defaultConfig}
        savedConfigs={savedConfigs}
        onSaved={onSaved}
      >
        <Button
          variant="outline"
          size="sm"
          data-testid="ai-default-change"
          {...adminControl(AdminControl.AI_CAPABILITY_OPEN)}
        >
          {defaultConfig?.enabled ? t('Change') : t('Set up')}
        </Button>
      </AiCapabilityDialog>
    </SettingsRow>
  );
}

function sourceLabel({
  capability,
  defaultConfig,
  providers,
}: {
  capability: AiToolCapability;
  defaultConfig: AiToolConfigWithoutSensitiveData | undefined;
  providers: AIProviderWithoutSensitiveData[];
}): string {
  if (defaultConfig?.enabled) {
    const choice = AiProviderToolConfig.safeParse(defaultConfig.config);
    if (!choice.success) {
      return (
        AI_TOOL_CATALOG.find(
          (info) => info.capability === capability,
        )?.providers.find((provider) => provider.id === defaultConfig.provider)
          ?.name ?? defaultConfig.provider
      );
    }
    const key = providers.find((p) => p.id === choice.data.aiProviderId);
    return [choice.data.modelId, key?.name].filter(Boolean).join(' · ');
  }
  if (capability === AiToolCapability.WEB_SCRAPING) {
    return t('Auto · basic fetch');
  }
  const fallback = autoFallback({ capability, providers });
  return isNil(fallback)
    ? t('Auto')
    : t('Auto · {key}', { key: fallback.name });
}

function autoFallback({
  capability,
  providers,
}: {
  capability: AiToolCapability;
  providers: AIProviderWithoutSensitiveData[];
}): AIProviderWithoutSensitiveData | undefined {
  const credits = providers.find(
    (provider) => provider.provider === AIProviderName.ACTIVEPIECES,
  );
  const chat = providers.find((provider) => provider.enabledForChat) ?? credits;
  const candidates =
    capability === AiToolCapability.EMBEDDINGS ? [chat, credits] : [chat];
  return candidates.find(
    (candidate): candidate is AIProviderWithoutSensitiveData =>
      !isNil(candidate) &&
      aiCapabilitySources.servesByDefault({ capability, provider: candidate }),
  );
}

function usedByOf(capability: AiToolCapability): string {
  switch (capability) {
    case AiToolCapability.EMBEDDINGS:
      return t('Knowledge bases');
    case AiToolCapability.WEB_SEARCH:
      return t('Chat, agents and Ask AI steps');
    case AiToolCapability.IMAGE_GENERATION:
      return t('Chat, agents and Generate Image steps');
    case AiToolCapability.WEB_SCRAPING:
      return t('Chat and agents');
  }
}

function forEdition(edition: ApEdition | null | undefined): AiToolCapability[] {
  return edition === ApEdition.COMMUNITY ? COMMUNITY_JOBS : JOB_ORDER;
}

const JOB_ORDER: AiToolCapability[] = [
  AiToolCapability.WEB_SEARCH,
  AiToolCapability.IMAGE_GENERATION,
  AiToolCapability.WEB_SCRAPING,
  AiToolCapability.EMBEDDINGS,
];

const COMMUNITY_JOBS: AiToolCapability[] = [
  AiToolCapability.WEB_SEARCH,
  AiToolCapability.IMAGE_GENERATION,
];

const JOB_ICON: Record<AiToolCapability, LucideIcon> = {
  [AiToolCapability.WEB_SEARCH]: Search,
  [AiToolCapability.IMAGE_GENERATION]: Image,
  [AiToolCapability.WEB_SCRAPING]: Globe,
  [AiToolCapability.EMBEDDINGS]: Database,
};

export const defaultsJobs = { forEdition };
