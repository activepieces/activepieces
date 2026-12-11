import { Permission } from '@activepieces/core-utils';
import { UncategorizedFolderId } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { pageWidth } from '@/app/components/project-layout/page-width';
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { useEmbedding } from '@/components/providers/embed-provider';
import { useAssistantContext } from '@/features/assistant/assistant-context';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { useSuppressAssistantToggle } from '@/features/assistant/use-suppress-assistant-toggle';
import { Button } from '@/components/ui/button';
import { useAgentsNavVisible } from '@/features/agents/hooks/agents-hooks';
import { automationsAgentsApi } from '@/features/automations/api/agents-list';
import { AutomationsEmptyState } from '@/features/automations/components/automations-empty-state';
import { useAutomationsMutations } from '@/features/automations/hooks/use-automations-mutations';
import { usePinnedItems } from '@/features/automations/hooks/use-pinned-items';
import { ListItem } from '@/features/automations/lib/types';
import { automationsUtils } from '@/features/automations/lib/utils';
import { ComposerHandle } from '@/features/chat';
import { flowsApi } from '@/features/flows/api/flows-api';
import { ImportFlowDialog } from '@/features/flows/components/import-flow-dialog';
import { tablesApi } from '@/features/tables/api/tables-api';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { useHomeGuard } from './home-guard';
import { InlinePrompt } from './inline-prompt';
import { NeedsAttention, useNeedsAttentionVisible } from './needs-attention';
import { RecentWork } from './recent-work';
import { Suggestions } from './suggestions';
import { useRunsToday, WhatRan } from './what-ran';

export function HomePage() {
  const guard = useHomeGuard();
  if (guard) {
    return guard;
  }
  const projectId = authenticationSession.getProjectId()!;
  return <HomeContent key={projectId} projectId={projectId} />;
}

function HomeContent({ projectId }: { projectId: string }) {
  useAssistantContext({ kind: 'home', label: t('Home') });
  const navigate = useNavigate();
  const { checkAccess } = useAuthorization();
  const aiOn = useAssistantAvailable();
  const panelOpen = useAssistantPanel((state) => state.open);
  const agentsVisible = useAgentsNavVisible();
  const canReadFlows = checkAccess(Permission.READ_FLOW);
  const canWriteFlows = checkAccess(Permission.WRITE_FLOW);
  const canReadTables = checkAccess(Permission.READ_TABLE);
  const canReadRuns = checkAccess(Permission.READ_RUN);
  const attentionVisible = useNeedsAttentionVisible();
  const { unpinItem } = usePinnedItems();
  const [isImportOpen, setIsImportOpen] = useState(false);
  const promptRef = useRef<ComposerHandle>(null);

  const flows = useQuery({
    queryKey: ['home-recent-flows', projectId],
    queryFn: async () => {
      const page = await flowsApi.list({
        projectId,
        limit: FLOWS_LIMIT,
        cursor: undefined,
        summary: true,
      });
      return page.data;
    },
    enabled: canReadFlows,
    staleTime: 30_000,
  });
  const others = useQuery({
    queryKey: ['home-recent-others', projectId, canReadTables, agentsVisible],
    queryFn: async (): Promise<ListItem[]> => {
      const [tables, agents] = await Promise.all([
        canReadTables
          ? tablesApi
              .list({ projectId, limit: RECENT_LIMIT, cursor: undefined })
              .then((page) => page.data)
          : [],
        agentsVisible ? automationsAgentsApi.listAll({ projectId }) : [],
      ]);
      return [
        ...tables.map(automationsUtils.tableToItem),
        ...agents.map(automationsUtils.agentToItem),
      ];
    },
    enabled: canReadTables || agentsVisible,
    staleTime: 30_000,
  });
  const invalidateFlows = () => {
    flows.refetch().catch(() => undefined);
  };
  const mutations = useAutomationsMutations({
    invalidateAll: invalidateFlows,
    clearSelection: () => undefined,
    unpinItem,
  });

  const isProjectEmpty =
    canReadFlows && flows.isSuccess && flows.data.length === 0;
  const showPrompt = aiOn && canWriteFlows && !panelOpen;
  useSuppressAssistantToggle(showPrompt);
  const recentItems = [
    ...(flows.data ?? []).map(automationsUtils.flowToItem),
    ...(others.data ?? []),
  ];

  return (
    <div className="@container flex flex-col pb-8">
      <Greeting
        empty={isProjectEmpty}
        aiOn={aiOn && canWriteFlows}
        projectId={projectId}
        showRunSummary={canReadRuns && !isProjectEmpty}
        actions={
          !aiOn &&
          canWriteFlows &&
          !isProjectEmpty && (
            <Button
              onClick={() => mutations.createFlow(undefined)}
              loading={mutations.isCreating}
            >
              <Plus />
              {t('New automation')}
            </Button>
          )
        }
      />
      <div className={cn('flex flex-col gap-8 pt-4', pageWidth.band)}>
        {showPrompt && <InlinePrompt ref={promptRef} />}
        {attentionVisible && (
          <NeedsAttention
            projectId={projectId}
            hideWhenHealthy={isProjectEmpty}
            limit={MAX_ATTENTION_ROWS}
          />
        )}
        {isProjectEmpty ? (
          aiOn && canWriteFlows ? (
            <>
              {showPrompt && (
                <Suggestions
                  projectId={projectId}
                  title={t('Try one of these')}
                  onPick={(text) => promptRef.current?.fill(text)}
                />
              )}
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 text-sm text-gray-11">
                <span>{t('Prefer to build by hand?')}</span>
                <Button
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => mutations.createFlow(undefined)}
                >
                  {t('New automation')}
                </Button>
                <span aria-hidden>·</span>
                <Button
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => navigate('/templates')}
                >
                  {t('Browse templates')}
                </Button>
                <span aria-hidden>·</span>
                <Button
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => setIsImportOpen(true)}
                >
                  {t('Import a flow')}
                </Button>
              </p>
            </>
          ) : (
            <AutomationsEmptyState
              kind="automations"
              canWrite={canWriteFlows}
              isCreating={mutations.isCreating}
              onCreate={() => mutations.createFlow(undefined)}
              onImport={() => setIsImportOpen(true)}
              onBrowseTemplates={() => navigate('/templates')}
            />
          )
        ) : (
          <>
            {canReadRuns && canReadFlows && <WhatRan projectId={projectId} />}
            {canReadFlows && (
              <RecentWork
                items={recentItems}
                isLoading={flows.isLoading || others.isLoading}
                isLoadingError={flows.isLoadingError}
                onRetry={flows.refetch}
              />
            )}
            {canWriteFlows && (
              <Suggestions
                projectId={projectId}
                title={t('Templates for your apps')}
              />
            )}
          </>
        )}
      </div>
      {canWriteFlows && (
        <ImportFlowDialog
          insideBuilder={false}
          folderId={UncategorizedFolderId}
          onRefresh={invalidateFlows}
          open={isImportOpen}
          onOpenChange={setIsImportOpen}
        />
      )}
    </div>
  );
}

function Greeting({
  empty,
  aiOn,
  projectId,
  showRunSummary,
  actions,
}: {
  empty: boolean;
  aiOn: boolean;
  projectId: string;
  showRunSummary: boolean;
  actions: React.ReactNode;
}) {
  const { data: user } = userHooks.useCurrentUser();
  const today = useRunsToday({ projectId, enabled: showRunSummary });
  const name = user?.firstName?.trim() ?? '';
  const title = empty
    ? name
      ? t('Welcome, {name}', { name })
      : t('Welcome')
    : greetingFor({ hour: new Date().getHours(), name });
  const summary = empty
    ? aiOn
      ? t(
          'Tell the Assistant what should happen, and it builds the automation with you.',
        )
      : t('Start from a template or build an automation step by step.')
    : showRunSummary && today.isSuccess
    ? today.total === 0
      ? t('No runs yet today')
      : t(
          '{total, plural, one {# run today} other {# runs today}} · {failed} failed',
          { total: today.total, failed: today.failed },
        )
    : null;
  return (
    <>
      <ProjectPageHeader
        title={t('Home')}
        width="band"
        actions={actions || undefined}
      />
      <div
        className={cn(
          'flex flex-col gap-1 pt-6',
          DASHBOARD_CONTENT_PADDING_X,
          pageWidth.band,
        )}
      >
        <h2 className="text-xl font-semibold tracking-tight text-gray-12">
          {title}
        </h2>
        {(summary !== null || (showRunSummary && today.isLoading)) && (
          <p className="min-h-5 text-sm text-gray-11 tabular-nums">{summary}</p>
        )}
      </div>
    </>
  );
}

function greetingFor({ hour, name }: { hour: number; name: string }) {
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  return t(
    '{part, select, morning {Good morning} afternoon {Good afternoon} other {Good evening}}{hasName, select, yes {, {name}} other {}}',
    { part, hasName: name ? 'yes' : 'no', name },
  );
}

const FLOWS_LIMIT = 50;
const RECENT_LIMIT = 10;
const MAX_ATTENTION_ROWS = 5;
