import { AIProviderName } from '@activepieces/core-utils';
import {
  AIProviderWithoutSensitiveData,
  PlatformModelTier,
  Project,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  ChevronRight,
  Cpu,
  Layers,
  LayoutGrid,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import {
  AdminEmpty,
  AdminPageHeader,
  AdminSection,
  SettingsPanel,
  adminPageResources,
  adminSurface,
} from '@/app/components/admin';
import { PlanFeatureSample } from '@/app/routes/platform/plan-feature-sample';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { LogoPlate } from '@/components/custom/logo-plate';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Avatar, AvatarGroup, AvatarGroupCount } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { internalErrorToast } from '@/components/ui/sonner';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AiProviderInfo, SUPPORTED_AI_PROVIDERS } from '@/features/agents';
import { LockedFeatureRow } from '@/features/billing';
import {
  aiProviderKeys,
  aiProviderMutations,
  aiProviderQueries,
  aiToolConfigQueries,
} from '@/features/platform-admin';
import { platformModelTierQueries } from '@/features/platform-admin/hooks/platform-model-tier-hooks';
import { projectCollectionUtils } from '@/features/projects';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

import { ConfigDetail } from './config-detail';
import { ConnectProviderDialog } from './connect-provider-dialog';
import { DefaultsSection } from './defaults-section';
import { KeyAbilityChips, keyAbilities } from './key-ability-chips';
import { KeyStatusBadge, keyStatusText } from './key-status';
import { ProjectSwatch } from './project-selection-panel';
import { ProviderLogo } from './provider-logo';

export function ProvidersTab() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<
    AIProviderWithoutSensitiveData | undefined
  >(undefined);
  const [credentialsVersion, setCredentialsVersion] = useState(0);
  const [dialogProvider, setDialogProvider] = useState<
    AIProviderName | undefined
  >(undefined);

  const queryClient = useQueryClient();
  const { platform } = platformHooks.useCurrentPlatform();
  const locked = !platform.plan.aiProvidersEnabled;
  const {
    data: providers,
    isLoading,
    isLoadingError: isProvidersError,
    refetch,
  } = aiProviderQueries.useAiProviderConfigs();
  const { data: projects } = projectCollectionUtils.useAllPlatformProjects();
  const { data: tiers } = platformModelTierQueries.useAdminList();
  const configs = (providers ?? []).filter(
    (provider) => provider.provider !== AIProviderName.ACTIVEPIECES,
  );
  const hasCredits = (providers ?? []).some(
    (provider) => provider.provider === AIProviderName.ACTIVEPIECES,
  );

  const { mutateAsync: deleteProvider } =
    aiProviderMutations.useDeleteAiProvider({
      onSuccess: () => refetch(),
    });
  const { mutate: recheckProvider, isPending: isRechecking } =
    aiProviderMutations.useRecheckAiProvider({
      onSuccess: ({ status }) => {
        refetch();
        const label = keyStatusText({ status });
        if (status === 'active') {
          toast.success(label ?? t('Saved'));
          return;
        }
        toast.error(label ?? t('Could not reach this provider'));
      },
      onError: (error) => {
        internalErrorToast({ error, title: t("Couldn't check key") });
      },
    });
  const onProviderSaved = () => {
    refetch();
  };
  const { mutateAsync: updateProvider, isPending: isUpdating } =
    aiProviderMutations.useUpdateAiProvider({
      onSuccess: onProviderSaved,
      onError: (error) => {
        internalErrorToast({ error, title: t("Couldn't save key") });
      },
    });
  const {
    mutateAsync: updateProviderFromConfirm,
    isPending: isUpdatingFromConfirm,
  } = aiProviderMutations.useUpdateAiProvider({
    onSuccess: onProviderSaved,
    meta: { inlineError: true },
  });

  const openConfig = (id: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('config', id);
    next.delete(CONFIG_TAB_PARAM);
    setSearchParams(next);
  };
  const closeConfig = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('config');
    next.delete(CONFIG_TAB_PARAM);
    setSearchParams(next);
  };
  const openConnect = (provider?: AIProviderName) => {
    setEditing(undefined);
    setDialogProvider(provider);
    setDialogOpen(true);
  };
  const openReplaceCredentials = (config: AIProviderWithoutSensitiveData) => {
    setEditing(config);
    setDialogProvider(undefined);
    setDialogOpen(true);
  };
  const onConnected = async (createdId?: string) => {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({
        queryKey: aiProviderKeys.configModels(),
      }),
    ]);
    if (createdId) {
      openConfig(createdId);
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set(CONFIG_TAB_PARAM, 'settings');
    setSearchParams(next, { replace: true });
    setCredentialsVersion((version) => version + 1);
  };

  const connectedProviders = [...new Set(configs.map((c) => c.provider))];
  const available = SUPPORTED_AI_PROVIDERS.filter(
    ({ provider }) => !connectedProviders.includes(provider),
  );

  if (isLoading) {
    return <ProvidersSkeleton />;
  }

  const activeConfig = configs.find(
    (config) => config.id === searchParams.get('config'),
  );
  const activeInfo = activeConfig
    ? providerInfoOf({ provider: activeConfig.provider })
    : undefined;
  if (activeConfig && activeInfo && !locked) {
    return (
      <>
        <ConfigDetail
          key={`${activeConfig.id}:${credentialsVersion}`}
          config={activeConfig}
          info={activeInfo}
          projects={projects}
          isSaving={isUpdating || isUpdatingFromConfirm}
          onSave={async (request, { inlineError }) => {
            const update = inlineError
              ? updateProviderFromConfirm
              : updateProvider;
            await update({ providerId: activeConfig.id, request });
          }}
          onDelete={() => deleteProvider(activeConfig.id)}
          onReplaceCredentials={() => openReplaceCredentials(activeConfig)}
          initialTab={
            searchParams.get(CONFIG_TAB_PARAM) === 'settings'
              ? 'settings'
              : 'models'
          }
          isRechecking={isRechecking}
          onRecheck={() => recheckProvider(activeConfig.id)}
          onBack={closeConfig}
        />
        <ConnectProviderDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          editing={editing}
          defaultProvider={dialogProvider}
          onConnected={onConnected}
        />
      </>
    );
  }

  const page = (
    <>
      <AdminPageHeader
        title={t('Providers')}
        badge={
          locked && configs.length > 0 ? (
            <Badge variant="secondary" className="gap-1 rounded-full px-2">
              <Lock className="size-3" />
              {t('Read-only')}
            </Badge>
          ) : undefined
        }
        description={
          locked && configs.length > 0
            ? t(
                "Your plan doesn't include your own AI keys. You can still delete them.",
              )
            : configs.length === 0
            ? t(
                'Connect a provider to turn on chat, agents, and AI steps across your platform.',
              )
            : t('Each key has its own models and project access.')
        }
        resources={adminPageResources.aiProviders}
      >
        {!locked && (
          <Button
            onClick={() => openConnect()}
            data-testid="ai-provider-add-key"
            {...adminControl(AdminControl.AI_PROVIDER_KEY_OPEN)}
          >
            <Plus className="size-4" />
            {t('Add key')}
          </Button>
        )}
      </AdminPageHeader>

      {!locked && !isProvidersError && (configs.length > 0 || hasCredits) && (
        <DefaultsSection
          showChat={configs.length > 0 || hasCredits}
          configs={configs}
          tiers={tiers ?? []}
          projectIds={(projects ?? []).map((project) => project.id)}
        />
      )}
      {isProvidersError ? (
        <DataFetchErrorState entity={t('AI providers')} onRetry={refetch} />
      ) : configs.length === 0 ? (
        <EmptyProviders onConnect={openConnect} />
      ) : (
        <>
          {locked && (
            <LockedFeatureRow
              unlocked={false}
              featureKey="UNIVERSAL_AI"
              line={t('Adding or changing AI keys is locked.')}
            />
          )}
          {connectedProviders.map((provider) => (
            <ProviderGroup
              key={provider}
              provider={provider}
              configs={configs.filter((config) => config.provider === provider)}
              projects={projects}
              tiers={tiers ?? []}
              locked={locked}
              onAdd={() => openConnect(provider)}
              onOpen={openConfig}
              onDelete={(id) => deleteProvider(id)}
            />
          ))}
          {!locked && available.length > 0 && (
            <AdminSection title={t('Also available')}>
              <ProviderTileGrid
                providers={available}
                onConnect={(provider) => openConnect(provider)}
              />
            </AdminSection>
          )}
        </>
      )}

      <ConnectProviderDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        defaultProvider={dialogProvider}
        onConnected={onConnected}
      />
    </>
  );

  if (configs.length === 0 && !isProvidersError) {
    return (
      <PlanFeatureSample feature="aiProviders">
        <div className="flex flex-col gap-6">{page}</div>
      </PlanFeatureSample>
    );
  }
  return page;
}

function ProviderGroup({
  provider,
  configs,
  projects,
  tiers,
  locked,
  onAdd,
  onOpen,
  onDelete,
}: {
  provider: AIProviderName;
  configs: AIProviderWithoutSensitiveData[];
  projects: Project[];
  tiers: PlatformModelTier[];
  locked: boolean;
  onAdd: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => Promise<unknown>;
}) {
  const info = providerInfoOf({ provider });
  if (!info) {
    return null;
  }

  return (
    <SettingsPanel flush>
      <header className="flex items-center gap-3 px-4 py-3">
        <ProviderLogo info={info} />
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-gray-12">
          {info.name}
        </h2>
        {!locked && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onAdd}
            {...adminControl(AdminControl.AI_PROVIDER_KEY_OPEN)}
          >
            <Plus className="size-4" />
            {t('Add key')}
          </Button>
        )}
      </header>
      <p className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-gray-11">
        {t('Keys')}
        <span className="tabular-nums">{configs.length}</span>
      </p>
      {configs.map((config) => (
        <ConfigRow
          key={config.id}
          config={config}
          projects={projects}
          tierCount={
            tiers.filter((tier) =>
              tier.entries.some((entry) => entry.configId === config.id),
            ).length
          }
          locked={locked}
          onOpen={() => onOpen(config.id)}
          onDelete={() => onDelete(config.id)}
        />
      ))}
    </SettingsPanel>
  );
}

function ConfigRow({
  config,
  projects,
  tierCount,
  locked,
  onOpen,
  onDelete,
}: {
  config: AIProviderWithoutSensitiveData;
  projects: Project[];
  tierCount: number;
  locked: boolean;
  onOpen: () => void;
  onDelete: () => Promise<unknown>;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { data: toolConfigs } = aiToolConfigQueries.useAiToolConfigs();
  const namedProjects = projects.filter((project) =>
    config.projectIds.includes(project.id),
  );
  const allowedProjectCount =
    config.projectScope === 'except'
      ? projects.length - namedProjects.length
      : namedProjects.length;
  const modelsLabel =
    config.modelScope === 'all'
      ? t('All models')
      : t('modelsCount', { count: config.modelIds.length });
  const projectsLabel =
    config.projectScope === 'all'
      ? t('All projects')
      : config.projectScope === 'except'
      ? t('exceptProjectsCount', { count: namedProjects.length })
      : t('projectsCount', { count: allowedProjectCount });

  return (
    <div
      data-testid="ai-provider-config-row"
      role={locked ? undefined : 'button'}
      tabIndex={locked ? undefined : 0}
      onClick={locked ? undefined : onOpen}
      onKeyDown={(event) => {
        if (!locked && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        'group flex items-center gap-4 px-4 py-3 transition-colors',
        !locked &&
          'cursor-pointer hover:bg-gray-4 active:bg-gray-5 focus-visible:bg-gray-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-8',
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <p className="truncate text-sm font-semibold text-gray-12">
            {config.name}
          </p>
          <KeyStatusBadge status={config.status} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-11 [&_svg]:text-gray-9">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex items-center gap-1">
                <Cpu className="size-3.5" />
                {modelsLabel}
              </span>
            </TooltipTrigger>
            {config.modelIds.length > 0 && (
              <TooltipContent className="max-w-64">
                {config.modelIds.join(', ')}
              </TooltipContent>
            )}
          </Tooltip>
          <span className="inline-flex items-center gap-1">
            <LayoutGrid className="size-3.5" />
            {projectsLabel}
          </span>
          {tierCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <Layers className="size-3.5" />
              {t('usedByTiersCount', { count: tierCount })}
            </span>
          )}
        </div>
        <KeyAbilityChips
          abilities={keyAbilities.of(config)}
          defaults={keyAbilities
            .defaultsOf({ keyId: config.id, toolConfigs: toolConfigs ?? [] })
            .map((keyDefault) => keyDefault.ability)}
        />
      </div>

      {config.projectScope !== 'all' && (
        <div className="flex min-w-0 items-center gap-2">
          <ProjectChips
            projects={namedProjects}
            excluded={config.projectScope === 'except'}
            allowedCount={allowedProjectCount}
          />
        </div>
      )}

      <div
        className="flex shrink-0 items-center gap-1"
        onClick={(event) => event.stopPropagation()}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn(
                'text-gray-11 opacity-0 transition-opacity hover:bg-danger-3 hover:text-danger-11 focus-visible:opacity-100 group-hover:opacity-100',
                locked && 'opacity-100',
              )}
              onClick={() => setDeleteOpen(true)}
              {...adminControl(AdminControl.AI_PROVIDER_KEY_DELETE_OPEN)}
            >
              <Trash2 className="size-4" />
              <span className="sr-only">{t('Delete')}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t('Delete')}</TooltipContent>
        </Tooltip>
        {!locked && (
          <ChevronRight className="size-4 text-gray-11 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-gray-12" />
        )}
        <ConfirmationDeleteDialog
          errorTitle={t("Couldn't delete key")}
          buttonText={t('Delete')}
          pendingText={t('Deleting…')}
          successVerb="deleted"
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={t('Delete {name}', { name: config.name })}
          message={t('Flows and agents that use this key will fail.')}
          entityName={config.name}
          showToast={true}
          controlId={AdminControl.AI_PROVIDER_KEY_DELETE_CONFIRM}
          mutationFn={async () => {
            await onDelete();
          }}
        />
      </div>
    </div>
  );
}

function ProjectChips({
  projects,
  excluded,
  allowedCount,
}: {
  projects: Project[];
  excluded: boolean;
  allowedCount: number;
}) {
  const shown = projects.slice(0, 3);
  const rest = projects.length - shown.length;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex min-w-0 items-center gap-1">
          {excluded && (
            <span className="shrink-0 text-sm text-gray-11">
              {t('All except')}
            </span>
          )}
          {shown.map((project) => (
            <ProjectSwatch key={project.id} project={project} />
          ))}
          {rest > 0 && (
            <span className="text-sm text-gray-11 tabular-nums">
              {t('+{count}', { count: rest })}
            </span>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {excluded
          ? t('{count} projects have access. Excluded: {names}', {
              count: allowedCount,
              names: projects.map((project) => project.displayName).join(', '),
            })
          : projects.map((project) => project.displayName).join(', ')}
      </TooltipContent>
    </Tooltip>
  );
}

function EmptyProviders({
  onConnect,
}: {
  onConnect: (provider?: AIProviderName) => void;
}) {
  return (
    <>
      <AdminEmpty
        media={<ProviderFaces />}
        title={t('No providers yet')}
        description={t('Add an API key to turn on chat, agents and AI steps.')}
        action={
          <Button
            variant="outline"
            onClick={() => onConnect()}
            {...adminControl(AdminControl.AI_PROVIDER_KEY_OPEN)}
          >
            <Plus className="size-4" />
            {t('Add key')}
          </Button>
        }
      />
      <AdminSection title={t('Choose a provider')}>
        <ProviderTileGrid
          providers={SUPPORTED_AI_PROVIDERS}
          onConnect={onConnect}
        />
      </AdminSection>
    </>
  );
}

function ProviderFaces() {
  const ranked = byImportance(SUPPORTED_AI_PROVIDERS);
  const shown = ranked.slice(0, PROVIDER_FACES_SHOWN);
  return (
    <AvatarGroup>
      {shown.map((info) => (
        <Avatar key={info.provider} size="lg" className="size-9">
          <LogoPlate
            src={info.logoUrl}
            alt={info.name}
            border
            className="size-full rounded-full"
            innerClassName="p-2"
          />
        </Avatar>
      ))}
      <AvatarGroupCount className="size-9 border border-gray-6 text-xs font-medium tabular-nums">
        {t('+{count}', { count: ranked.length - shown.length })}
      </AvatarGroupCount>
    </AvatarGroup>
  );
}

function ProviderTileGrid({
  providers,
  onConnect,
}: {
  providers: AiProviderInfo[];
  onConnect: (provider: AIProviderName) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {byImportance(providers).map((info) => (
        <ProviderTile
          key={info.provider}
          info={info}
          onConnect={() => onConnect(info.provider)}
        />
      ))}
    </div>
  );
}

function ProviderTile({
  info,
  onConnect,
}: {
  info: AiProviderInfo;
  onConnect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onConnect}
      className={cn(
        adminSurface.card,
        'group flex min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-8',
      )}
      {...adminControl(AdminControl.AI_PROVIDER_OPEN)}
    >
      <ProviderLogo info={info} />
      <span className="flex min-w-0 flex-1">
        <TextWithTooltip tooltipMessage={info.name}>
          <span className="truncate text-sm font-medium text-gray-12">
            {info.name}
          </span>
        </TextWithTooltip>
      </span>
      <ChevronRight className="size-4 shrink-0 text-gray-9 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-gray-12" />
    </button>
  );
}

function byImportance(providers: AiProviderInfo[]): AiProviderInfo[] {
  const rank = (provider: AIProviderName) => {
    const index = PROVIDERS_BY_IMPORTANCE.indexOf(provider);
    return index === -1 ? PROVIDERS_BY_IMPORTANCE.length : index;
  };
  return [...providers].sort((a, b) => rank(a.provider) - rank(b.provider));
}

function ProvidersSkeleton() {
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-9 w-24 rounded-lg" />
      </div>
      <div
        className={cn(adminSurface.card, 'flex items-center gap-4 px-5 py-4')}
      >
        <Skeleton className="size-9 shrink-0 rounded-lg" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-64" />
        </div>
        <Skeleton className="h-9 w-52 rounded-lg" />
      </div>
      {[0, 1].map((group) => (
        <section
          key={group}
          className={cn(adminSurface.card, 'flex flex-col overflow-hidden')}
        >
          <div className="flex items-center gap-4 border-b p-5">
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="h-8 w-20 rounded-lg" />
          </div>
          {[0, 1].map((row) => (
            <div key={row} className="flex flex-col gap-2 px-5 py-4">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-56" />
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

function providerInfoOf({
  provider,
}: {
  provider: AIProviderName;
}): AiProviderInfo | undefined {
  return SUPPORTED_AI_PROVIDERS.find(
    (candidate) => candidate.provider === provider,
  );
}

const CONFIG_TAB_PARAM = 'tab';

const PROVIDER_FACES_SHOWN = 5;

const PROVIDERS_BY_IMPORTANCE: AIProviderName[] = [
  AIProviderName.ANTHROPIC,
  AIProviderName.OPENAI,
  AIProviderName.GOOGLE,
  AIProviderName.AZURE,
  AIProviderName.BEDROCK,
  AIProviderName.VERTEX,
  AIProviderName.META,
  AIProviderName.MISTRAL,
  AIProviderName.COHERE,
  AIProviderName.XAI,
  AIProviderName.DEEPSEEK,
  AIProviderName.OPENROUTER,
  AIProviderName.VERCEL_GATEWAY,
  AIProviderName.QWEN,
  AIProviderName.NVIDIA,
  AIProviderName.MOONSHOT,
  AIProviderName.MINIMAX,
  AIProviderName.ZAI,
  AIProviderName.CLOUDFLARE_GATEWAY,
  AIProviderName.LITELLM,
  AIProviderName.CUSTOM,
];
