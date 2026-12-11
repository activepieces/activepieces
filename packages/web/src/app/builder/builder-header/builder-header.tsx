import { ApResourceKind, Permission } from '@activepieces/core-utils';
import {
  FlowOperationType,
  FlowRun,
  FlowVersionState,
  isFlowRunStateTerminal,
  LockResourceResponse,
  RunEnvironment,
  UncategorizedFolderId,
  isNil,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  ArrowLeft,
  ChevronDown,
  History,
  Magnet,
  Pencil,
  Play,
  Repeat,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  createSearchParams,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';

import { useBuilderStateContext } from '@/app/builder/builder-hooks';
import { RightSideBarType } from '@/app/builder/types';
import { AssistantIconToggle } from '@/app/components/shell/assistant-column';
import { ActiveUsersWidget } from '@/components/custom/active-users-widget';
import EditableText from '@/components/custom/editable-text';
import { HomeButton } from '@/components/custom/home-button';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { aiHighlightKey } from '@/features/chat/lib/follow/ai-highlight-key';
import { useAiHighlight } from '@/features/chat/lib/follow/use-ai-highlight';
import { RunStatus } from '@/features/flow-runs';
import { FixWithAssistantButton } from '@/features/flow-runs/components/fix-with-assistant';
import { FlowStatusToggle, flowHooks } from '@/features/flows';
import { foldersHooks } from '@/features/folders';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { useIsMobile } from '@/hooks/use-mobile';
import { authenticationSession } from '@/lib/authentication-session';
import { NEW_FLOW_QUERY_PARAM } from '@/lib/route-utils';
import { FlowVersionStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import FlowActionMenu from '../../components/flow-actions-menu';
import { OverwriteDraftDialog } from '../flow-versions/overwrite-draft-dialog';
import {
  RunNavButtons,
  RunNavMenuItems,
  useRunNeighbours,
} from '../run-view/run-nav-buttons';
import { RunRetryMenu } from '../run-view/run-retry-menu';

import { ApprovalActions } from './approval-actions';
import { DiscardChangesDialog } from './discard-changes-dialog';
import {
  FlowConnectionsDialog,
  ReconnectNeededChip,
} from './flow-connections-dialog';
import {
  EditFlowOrViewDraftButton,
  useEditFlowAction,
} from './flow-status/view-draft-or-edit-flow-button';
import { HeaderMoreMenu } from './header-more-menu';
import { HeaderStatus, useFlowVersionStatus } from './header-status';
import { PublishButton, useShowPublishButton } from './publish-button';
import { TestFlowButton, useTestFlowAction } from './test-flow-button';

export const BuilderHeader = ({ lockedBy }: BuilderHeaderProps) => {
  const [queryParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isRunsPage = location.pathname.includes('/runs/');
  const queryClient = useQueryClient();
  const { checkAccess } = useAuthorization();
  const canEditFlow = checkAccess(Permission.WRITE_FLOW);
  const canReadRuns = checkAccess(Permission.READ_RUN);
  const [
    flow,
    flowVersion,
    moveToFolderClientSide,
    applyOperation,
    rightSidebar,
    setRightSidebar,
    savePendingEdits,
    readonly,
    run,
  ] = useBuilderStateContext((state) => [
    state.flow,
    state.flowVersion,
    state.moveToFolderClientSide,
    state.applyOperation,
    state.rightSidebar,
    state.setRightSidebar,
    state.savePendingEdits,
    state.readonly,
    state.run,
  ]);

  useAiHighlight({
    resource: { kind: ApResourceKind.FLOW, id: flow.id },
    key: aiHighlightKey.flowName(flow.id),
  });
  useAiHighlight({
    resource: { kind: ApResourceKind.FLOW, id: flow.id },
    key: aiHighlightKey.flowStatus(flow.id),
  });

  const { embedState } = useEmbedding();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { data: folderData } = foldersHooks.useFolder(
    flow.folderId ?? UncategorizedFolderId,
  );
  const isNarrow = useIsMobile();
  const versionStatus = useFlowVersionStatus();
  const showPublish = useShowPublishButton();
  const isFlowLocked = !isNil(lockedBy);
  const isRunView = !isNil(run);
  const isLatestVersion =
    flowVersion.state === FlowVersionState.DRAFT ||
    flowVersion.id === flow.publishedVersionId;

  const [isEditingFlowName, setIsEditingFlowName] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  useEffect(() => {
    setIsEditingFlowName(queryParams.get(NEW_FLOW_QUERY_PARAM) === 'true');
  }, []);

  const goToFlowsPage = () => {
    navigate({
      pathname: authenticationSession.appendProjectRoutePrefix('/flows'),
      search: createSearchParams({
        folderId: folderData?.id ?? UncategorizedFolderId,
      }).toString(),
    });
  };
  const goBack = () => {
    if (isRunsPage) {
      if (location.key !== 'default') {
        navigate(-1);
        return;
      }
      navigate(authenticationSession.appendProjectRoutePrefix('/runs'));
      return;
    }
    goToFlowsPage();
  };

  const showConnections =
    isLatestVersion && !isRunView && !embedState.hideConnectionsInBuilder;
  const showOnSwitch =
    !isNil(flow.publishedVersionId) &&
    !(isRunView && isNarrow) &&
    (isRunView ||
      flowVersion.id === flow.publishedVersionId ||
      flowVersion.state === FlowVersionState.DRAFT);
  const canDiscard =
    canEditFlow &&
    !readonly &&
    !isRunView &&
    versionStatus === FlowVersionStatus.UNPUBLISHED_CHANGES;
  const showBack = !embedState.isEmbedded;

  const historyTab =
    isRunView && canReadRuns
      ? RightSideBarType.RUNS
      : RightSideBarType.VERSIONS;
  const isHistoryOpen =
    rightSidebar === RightSideBarType.RUNS ||
    rightSidebar === RightSideBarType.VERSIONS;

  const toggleHistory = () =>
    setRightSidebar(isHistoryOpen ? RightSideBarType.NONE : historyTab);

  const flowName = (
    <div
      data-ai-field={aiHighlightKey.flowName(flow.id)}
      className={cn('relative flex min-w-16 items-center gap-0.5 rounded-md', {
        'max-w-[480px]': !isEditingFlowName || readonly,
      })}
      data-testid="builder-flow-name"
    >
      {!embedState.hideFlowNameInBuilder && (
        <EditableText
          className="hover:cursor-text truncate text-sm font-medium text-gray-12"
          value={flowVersion.displayName}
          readonly={readonly}
          onValueChange={(value) => {
            applyOperation(
              {
                type: FlowOperationType.CHANGE_NAME,
                request: { displayName: value },
              },
              () => {
                flowHooks.invalidateFlowsQuery(queryClient);
              },
            );
          }}
          isEditing={isEditingFlowName && !readonly}
          setIsEditing={setIsEditingFlowName}
          tooltipContent=""
        />
      )}
      <FlowActionMenu
        savePendingEdits={savePendingEdits}
        flow={flow}
        flowVersion={flowVersion}
        readonly={readonly}
        onDelete={goToFlowsPage}
        onRename={() => setIsEditingFlowName(true)}
        onMoveTo={(folderId) => moveToFolderClientSide(folderId)}
        onConnectionsClick={
          showConnections ? () => setConnectionsOpen(true) : undefined
        }
        onDiscardChangesClick={
          canDiscard ? () => setDiscardOpen(true) : undefined
        }
      >
        <Button
          variant="ghost"
          size="icon-xs"
          data-testid="builder-flow-menu"
          aria-label={t('Flow actions')}
        >
          <ChevronDown className="size-4 text-gray-11" />
        </Button>
      </FlowActionMenu>
    </div>
  );

  return (
    <header className="@container select-none border-b border-gray-6 bg-gray-1">
      <div className="flex h-12 items-center gap-4 px-2 @max-xl:gap-2">
        <div className="flex min-w-8 grow items-center gap-1">
          {embedState.isEmbedded && <HomeButton />}
          {showBack && !embedState.disableNavigationInBuilder && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={isRunsPage ? t('Back') : t('Back to flows')}
                  onClick={goBack}
                >
                  <ArrowLeft className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {isRunsPage ? t('Back') : t('Back to flows')}
              </TooltipContent>
            </Tooltip>
          )}
          <nav
            aria-label={t('Breadcrumb')}
            className="flex min-w-0 items-center gap-1 text-sm"
          >
            {!embedState.disableNavigationInBuilder && (
              <>
                <button
                  type="button"
                  onClick={goToFlowsPage}
                  className="min-w-0 max-w-48 truncate rounded-md px-1 text-gray-11 hover:text-gray-12 @max-3xl:hidden"
                >
                  {getProjectName(project)}
                </button>
                {!embedState.hideFlowNameInBuilder && (
                  <span aria-hidden className="text-gray-11 @max-3xl:hidden">
                    /
                  </span>
                )}
              </>
            )}
            {flowName}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2 @max-xl:gap-1">
          {showConnections && (
            <ReconnectNeededChip onClick={() => setConnectionsOpen(true)} />
          )}
          {!embedState.hideActiveUsers && (
            <div className="@max-4xl:hidden">
              <ActiveUsersWidget resourceId={flow.id} />
            </div>
          )}
          <div
            className="flex shrink-0 items-center gap-2 px-1 @max-xl:px-0"
            data-ai-field={aiHighlightKey.flowStatus(flow.id)}
          >
            {run ? (
              <>
                <RunStatus status={run.status} />
                {run.environment === RunEnvironment.TESTING && (
                  <Badge variant="outline">{t('Test run')}</Badge>
                )}
              </>
            ) : (
              <HeaderStatus isNarrow={isNarrow} />
            )}
          </div>
          {showOnSwitch && (
            <div
              className={cn('shrink-0 border-l border-gray-6 pl-3', {
                'border-0 pl-0': isNarrow,
              })}
            >
              <FlowStatusToggle flow={flow} labelled={true} />
            </div>
          )}
          {!isNarrow && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('History')}
                  aria-pressed={isHistoryOpen}
                  className={cn({ 'bg-gray-4': isHistoryOpen })}
                  onClick={toggleHistory}
                >
                  <History className="size-4" />
                  <span className="@max-5xl:hidden">{t('History')}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {t('Versions and runs')}
              </TooltipContent>
            </Tooltip>
          )}
          <AssistantIconToggle />
          <HeaderActions
            isRunsPage={isRunsPage}
            versionStatus={versionStatus}
            showPublish={showPublish}
            canEditFlow={canEditFlow}
            isNarrow={isNarrow}
            historyItem={
              <DropdownMenuItem onSelect={toggleHistory}>
                <History className="size-4" />
                {isHistoryOpen ? t('Close history') : t('History')}
              </DropdownMenuItem>
            }
          />
        </div>
      </div>
      {!canEditFlow && (
        <div
          role="status"
          className="flex min-h-10 items-center border-t border-gray-6 bg-gray-2 px-4 text-sm text-gray-11"
        >
          {t('View only · Ask a project admin to edit')}
        </div>
      )}
      {showConnections && (
        <FlowConnectionsDialog
          isFlowLocked={isFlowLocked}
          open={connectionsOpen}
          onOpenChange={setConnectionsOpen}
        />
      )}
      {canDiscard && (
        <DiscardChangesDialog
          open={discardOpen}
          onOpenChange={setDiscardOpen}
        />
      )}
    </header>
  );
};

const HeaderActions = ({
  isRunsPage,
  versionStatus,
  showPublish,
  canEditFlow,
  isNarrow,
  historyItem,
}: HeaderActionsProps) => {
  const [run, readonly, flowVersion] = useBuilderStateContext((state) => [
    state.run,
    state.readonly,
    state.flowVersion,
  ]);
  if (!isNil(run)) {
    return (
      <RunActions
        run={run}
        isRunsPage={isRunsPage}
        isNarrow={isNarrow}
        historyItem={historyItem}
      />
    );
  }
  if (versionStatus === FlowVersionStatus.WAITING_FOR_APPROVAL) {
    return <ApprovalActions isNarrow={isNarrow} moreItems={historyItem} />;
  }
  if (versionStatus === FlowVersionStatus.OLD_VERSION) {
    return (
      <OldVersionActions
        canEditFlow={canEditFlow}
        isNarrow={isNarrow}
        historyItem={historyItem}
      />
    );
  }
  if (readonly) {
    const isViewingDraft = flowVersion.state === FlowVersionState.DRAFT;
    return (
      <div className="flex items-center gap-2">
        {isNarrow && <HeaderMoreMenu>{historyItem}</HeaderMoreMenu>}
        {!isViewingDraft && <ReadonlyEditButton />}
      </div>
    );
  }
  return (
    <EditActions
      showPublish={showPublish}
      isNarrow={isNarrow}
      historyItem={historyItem}
    />
  );
};

const ReadonlyEditButton = () => {
  const editAction = useEditFlowAction();
  return <EditFlowOrViewDraftButton action={editAction} variant="default" />;
};

const RunActions = ({
  run,
  isRunsPage,
  isNarrow,
  historyItem,
}: {
  run: FlowRun;
  isRunsPage: boolean;
  isNarrow: boolean;
  historyItem: React.ReactNode;
}) => {
  const editAction = useEditFlowAction();
  const neighbours = useRunNeighbours({ run, active: isRunsPage });
  const liveFollow = useResumeLiveFollow();
  const canRetry = run.environment === RunEnvironment.PRODUCTION;
  const editInMenu = isNarrow && canRetry;
  return (
    <div className="flex items-center gap-2">
      {isNarrow ? (
        <HeaderMoreMenu>
          {historyItem}
          {liveFollow.visible && (
            <DropdownMenuItem onSelect={liveFollow.resume}>
              <Magnet className="size-4" />
              {t('Follow run updates')}
            </DropdownMenuItem>
          )}
          <RunNavMenuItems neighbours={neighbours} />
          {editInMenu && (
            <DropdownMenuItem onSelect={editAction.onClick}>
              <Pencil className="size-4" />
              {editAction.text}
            </DropdownMenuItem>
          )}
        </HeaderMoreMenu>
      ) : (
        <>
          {liveFollow.visible && (
            <Button variant="ghost" size="sm" onClick={liveFollow.resume}>
              <Magnet className="size-4" />
              {t('Follow run updates')}
            </Button>
          )}
          <RunNavButtons neighbours={neighbours} />
        </>
      )}
      <FixWithAssistantButton run={run} size={isNarrow ? 'icon-sm' : 'sm'} />
      {canRetry && (
        <RunRetryMenu run={run} viewedRunId={run.id}>
          {({ isRetrying }) => (
            <Button
              size={isNarrow ? 'icon-sm' : 'sm'}
              variant="outline"
              loading={isRetrying}
              aria-label={t('Retry')}
            >
              <Repeat className="size-4" />
              {!isNarrow && (
                <>
                  {t('Retry')}
                  <ChevronDown className="size-4 text-gray-11" />
                </>
              )}
            </Button>
          )}
        </RunRetryMenu>
      )}
      {!editInMenu && (
        <EditFlowOrViewDraftButton action={editAction} variant="default" />
      )}
    </div>
  );
};

const OldVersionActions = ({
  canEditFlow,
  isNarrow,
  historyItem,
}: {
  canEditFlow: boolean;
  isNarrow: boolean;
  historyItem: React.ReactNode;
}) => {
  const flowVersion = useBuilderStateContext((state) => state.flowVersion);
  const versionNumber = flowHooks.useGetFlowVersionNumber({
    flowId: flowVersion.flowId,
    versionId: flowVersion.id,
  });
  const editAction = useEditFlowAction({ backToDraft: true });
  const renderUseAsDraft = (trigger: React.ReactNode) => (
    <OverwriteDraftDialog
      versionId={flowVersion.id}
      versionNumber={versionNumber.toString()}
      onConfirm={undefined}
    >
      {trigger}
    </OverwriteDraftDialog>
  );
  return (
    <div className="flex items-center gap-2">
      {isNarrow ? (
        <HeaderMoreMenu>
          {historyItem}
          {canEditFlow &&
            renderUseAsDraft(
              <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                <Pencil className="size-4" />
                {t('Use as draft')}
              </DropdownMenuItem>,
            )}
        </HeaderMoreMenu>
      ) : (
        canEditFlow &&
        renderUseAsDraft(
          <Button variant="outline" size="sm">
            {t('Use as draft')}
          </Button>,
        )
      )}
      <EditFlowOrViewDraftButton action={editAction} variant="default" />
    </div>
  );
};

const EditActions = ({
  showPublish,
  isNarrow,
  historyItem,
}: {
  showPublish: boolean;
  isNarrow: boolean;
  historyItem: React.ReactNode;
}) => {
  const testAction = useTestFlowAction();
  return (
    <div className="flex items-center gap-2">
      {isNarrow ? (
        <HeaderMoreMenu>
          {historyItem}
          {!testAction.hidden && (
            <DropdownMenuItem
              disabled={
                !isNil(testAction.disabledReason) || testAction.isTestingFlow
              }
              onSelect={testAction.onClick}
            >
              <Play className="size-4" />
              <span className="flex flex-col">
                {testAction.label}
                {testAction.disabledReason && (
                  <span className="text-xs text-gray-11">
                    {testAction.disabledReason}
                  </span>
                )}
              </span>
            </DropdownMenuItem>
          )}
        </HeaderMoreMenu>
      ) : (
        <TestFlowButton action={testAction} />
      )}
      {showPublish && <PublishButton />}
    </div>
  );
};

const useResumeLiveFollow = () => {
  const [run, userManuallySelectedStepDuringRun, resumeLiveFollow] =
    useBuilderStateContext((state) => [
      state.run,
      state.userManuallySelectedStepDuringRun,
      state.resumeLiveFollow,
    ]);
  const isRunTerminal =
    isNil(run) ||
    isFlowRunStateTerminal({ status: run.status, ignoreInternalError: false });
  return {
    visible: !isRunTerminal && userManuallySelectedStepDuringRun,
    resume: resumeLiveFollow,
  };
};

type HeaderActionsProps = {
  isRunsPage: boolean;
  versionStatus: FlowVersionStatus;
  showPublish: boolean;
  canEditFlow: boolean;
  isNarrow: boolean;
  historyItem: React.ReactNode;
};

type BuilderHeaderProps = {
  lockedBy: LockResourceResponse['lock'];
};
