import { Permission } from '@activepieces/core-utils';
import { UncategorizedFolderId } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { pageWidth } from '@/app/components/project-layout/page-width';
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { useEmbedding } from '@/components/providers/embed-provider';
import { useAssistantContext } from '@/features/assistant/assistant-context';
import { AutomationsEmptyState } from '@/features/automations/components/automations-empty-state';
import { useAutomationsMutations } from '@/features/automations/hooks/use-automations-mutations';
import { usePinnedItems } from '@/features/automations/hooks/use-pinned-items';
import { FlowListItem } from '@/features/automations/lib/types';
import { automationsUtils } from '@/features/automations/lib/utils';
import { StartChatComposer } from '@/features/chat';
import { flowsApi } from '@/features/flows/api/flows-api';
import { ImportFlowDialog } from '@/features/flows/components/import-flow-dialog';
import {
  useChatEnabled,
  useChatOn,
} from '@/features/workspace/lib/use-chat-on';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { canSeeHome, determineDefaultRoute } from '@/lib/route-utils';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { NeedsAttention, useNeedsAttentionVisible } from './needs-attention';
import { RecentFlows } from './recent-flows';

export function HomePage() {
  const { checkAccess } = useAuthorization();
  const { embedState } = useEmbedding();
  const chatEnabled = useChatEnabled();
  if (embedState.isEmbedded || !canSeeHome(checkAccess)) {
    return (
      <Navigate
        replace
        to={determineDefaultRoute({
          checkAccess,
          chatEnabled,
          embedded: embedState.isEmbedded,
        })}
      />
    );
  }
  const projectId = authenticationSession.getProjectId()!;
  return <HomeContent key={projectId} projectId={projectId} />;
}

function HomeContent({ projectId }: { projectId: string }) {
  useAssistantContext({ kind: 'home', label: t('Home') });
  const navigate = useNavigate();
  const { checkAccess } = useAuthorization();
  const chatOn = useChatOn();
  const canReadFlows = checkAccess(Permission.READ_FLOW);
  const canWriteFlows = checkAccess(Permission.WRITE_FLOW);
  const attentionVisible = useNeedsAttentionVisible();
  const { unpinItem } = usePinnedItems();
  const [isImportOpen, setIsImportOpen] = useState(false);

  const flows = useQuery({
    queryKey: ['home-recent-flows', projectId],
    queryFn: async (): Promise<FlowListItem[]> => {
      const page = await flowsApi.list({
        projectId,
        limit: FLOWS_LIMIT,
        cursor: undefined,
        summary: true,
      });
      return page.data.flatMap((flow) => {
        const item = automationsUtils.flowToItem(flow);
        return item.type === 'flow' ? [item] : [];
      });
    },
    enabled: canReadFlows,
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
  const showComposer = chatOn && canWriteFlows;

  return (
    <div className="flex flex-col pb-8">
      <ProjectPageHeader title={t('Home')} width="band" />
      <div className={cn('flex flex-col gap-8 pt-4', pageWidth.band)}>
        {showComposer && (
          <div
            className={cn(
              'w-full max-w-(--container-chat-md)',
              DASHBOARD_CONTENT_PADDING_X,
            )}
          >
            <StartChatComposer
              placeholder={t('Describe a flow to build, or ask anything')}
            />
          </div>
        )}
        {attentionVisible && (
          <NeedsAttention
            projectId={projectId}
            hideWhenHealthy={isProjectEmpty}
          />
        )}
        {isProjectEmpty ? (
          <AutomationsEmptyState
            kind="automations"
            canWrite={canWriteFlows}
            isCreating={mutations.isCreating}
            onCreate={() => mutations.createFlow(undefined)}
            onImport={() => setIsImportOpen(true)}
            onBrowseTemplates={() => navigate('/templates')}
          />
        ) : (
          canReadFlows && (
            <RecentFlows
              items={flows.data ?? []}
              isLoading={flows.isLoading}
              isLoadingError={flows.isLoadingError}
              onRetry={flows.refetch}
            />
          )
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

const FLOWS_LIMIT = 50;
