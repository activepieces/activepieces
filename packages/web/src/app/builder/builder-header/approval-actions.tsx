import {
  FlowApprovalRequestState,
  FlowVersionState,
  isNil,
  Permission,
  tryCatch,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Undo2, X } from 'lucide-react';
import { useState } from 'react';

import { RightSideBarType } from '@/app/builder/types';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  flowApprovalsHooks,
  RejectApprovalDialog,
} from '@/features/flow-approvals';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { useBuilderStateContext } from '../builder-hooks';

import { HeaderMoreMenu } from './header-more-menu';

export const usePendingApproval = () => {
  const [flowVersion] = useBuilderStateContext((state) => [state.flowVersion]);
  const { platform } = platformHooks.useCurrentPlatform();
  const featureEnabled = platform.plan.environmentsEnabled;
  const { data: latestApproval } = flowApprovalsHooks.useApprovalForVersion(
    featureEnabled ? flowVersion.id : undefined,
  );
  if (
    !featureEnabled ||
    isNil(latestApproval) ||
    flowVersion.state !== FlowVersionState.LOCKED ||
    latestApproval.state !== FlowApprovalRequestState.PENDING
  ) {
    return null;
  }
  return latestApproval;
};

export const ApprovalActions = ({
  isNarrow,
  moreItems,
}: {
  isNarrow: boolean;
  moreItems: React.ReactNode;
}) => {
  const latestApproval = usePendingApproval();
  const [
    flow,
    flowVersion,
    setFlow,
    setVersion,
    setRightSidebar,
    savePendingEdits,
  ] = useBuilderStateContext((state) => [
    state.flow,
    state.flowVersion,
    state.setFlow,
    state.setVersion,
    state.setRightSidebar,
    state.savePendingEdits,
  ]);
  const { checkAccess } = useAuthorization();
  const { mutateAsync: approve, isPending: isApproving } =
    flowApprovalsHooks.useApprove();
  const { mutateAsync: withdraw, isPending: isWithdrawing } =
    flowApprovalsHooks.useWithdraw();
  const [rejectOpen, setRejectOpen] = useState(false);

  if (isNil(latestApproval)) {
    return null;
  }

  const handleWithdraw = async () => {
    const { error: saveError } = await tryCatch(savePendingEdits);
    if (!isNil(saveError)) {
      return;
    }
    const previousVersion = flowVersion;
    setVersion({ ...flowVersion, state: FlowVersionState.DRAFT });
    setRightSidebar(RightSideBarType.NONE);
    try {
      await withdraw(latestApproval.id);
    } catch (err) {
      setVersion(previousVersion);
      throw err;
    }
  };
  const handleApprove = async () => {
    const previousFlow = flow;
    setFlow({
      ...flow,
      publishedVersionId: latestApproval.flowVersionId,
      status: latestApproval.requestedStatus,
    });
    setVersion(flowVersion, false);
    try {
      await approve(latestApproval.id);
    } catch (err) {
      setFlow(previousFlow);
      setVersion(previousFlow.version, false);
      throw err;
    }
  };

  const isApprover = checkAccess(Permission.PUBLISH_SENSITIVE_FLOW_ACCESS);
  const isOwnRequest =
    latestApproval.submitterId === authenticationSession.getCurrentUserId();
  const showWithdraw = !isApprover || isOwnRequest;
  const busy = isApproving || isWithdrawing;

  const withdrawInMenu = showWithdraw && isApprover && isNarrow;
  const rejectInMenu = isApprover && isNarrow;

  return (
    <div className="flex items-center gap-2" data-testid="flow-approval-banner">
      {isNarrow && (
        <HeaderMoreMenu>
          {moreItems}
          {withdrawInMenu && (
            <DropdownMenuItem disabled={busy} onSelect={handleWithdraw}>
              <Undo2 className="size-4" />
              {t('Withdraw request')}
            </DropdownMenuItem>
          )}
          {rejectInMenu && (
            <DropdownMenuItem
              disabled={busy}
              onSelect={() => setRejectOpen(true)}
            >
              <X className="size-4" />
              {t('Reject')}
            </DropdownMenuItem>
          )}
        </HeaderMoreMenu>
      )}
      {showWithdraw && !withdrawInMenu && (
        <Button
          size="sm"
          variant={isApprover ? 'ghost' : 'outline'}
          loading={isWithdrawing}
          disabled={busy}
          onClick={handleWithdraw}
        >
          {t('Withdraw request')}
        </Button>
      )}
      {isApprover && (
        <>
          {!rejectInMenu && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setRejectOpen(true)}
            >
              {t('Reject')}
            </Button>
          )}
          <RejectApprovalDialog
            requestId={latestApproval.id}
            open={rejectOpen}
            onOpenChange={setRejectOpen}
          />
          <Button
            size="sm"
            loading={isApproving}
            disabled={busy}
            onClick={handleApprove}
          >
            {t('Approve')}
          </Button>
        </>
      )}
    </div>
  );
};
