import { Permission } from '@activepieces/core-utils';
import {
  FlowCreator,
  FlowVersionMetadata,
  FlowVersionState,
} from '@activepieces/shared';
import { t } from 'i18next';
import { MoreHorizontal, Eye, Pencil } from 'lucide-react';
import React, { useState } from 'react';

import { useBuilderStateContext } from '@/app/builder/builder-hooks';
import { CardListItem } from '@/components/custom/card-list';
import { FormattedDate } from '@/components/custom/formatted-date';
import { StatusBadge } from '@/components/custom/status-badge';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { UserAvatar } from '@/components/custom/user-avatar';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { flowHooks } from '@/features/flows';
import { FlowCreatedByBadge } from '@/features/flows/components/flow-created-by-badge';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { FlowVersionStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { OverwriteDraftDialog } from './overwrite-draft-dialog';

const FlowVersionDetailsCard = React.memo(
  ({
    flowVersion,
    selected,
    publishedVersionId,
    flowVersionNumber,
    createdBy,
    waitingForApproval,
  }: FlowVersionDetailsCardProps) => {
    const { checkAccess } = useAuthorization();
    const userHasPermissionToWriteFlow = checkAccess(Permission.WRITE_FLOW);
    const [setVersion, setReadonly] = useBuilderStateContext((state) => [
      state.setVersion,
      state.setReadOnly,
    ]);
    const [dropdownMenuOpen, setDropdownMenuOpen] = useState(false);
    const { mutate: viewVersion, isPending } = flowHooks.useFetchFlowVersion({
      onSuccess: (populatedFlowVersion) => {
        setVersion(populatedFlowVersion);
        setReadonly(
          populatedFlowVersion.state === FlowVersionState.LOCKED ||
            !userHasPermissionToWriteFlow,
        );
      },
    });

    const showAuthor = !useEmbedding().embedState.isEmbedded;
    const author = flowVersion.updatedByUser
      ? `${flowVersion.updatedByUser.firstName} ${flowVersion.updatedByUser.lastName}`.trim()
      : null;
    const isDraft = flowVersion.state === FlowVersionState.DRAFT;
    const isPublished = flowVersion.id === publishedVersionId;

    return (
      <CardListItem
        interactive={false}
        className={cn('px-4 gap-3', { 'bg-gray-3': selected })}
        aria-current={selected ? 'true' : undefined}
        data-testid="flow-version-card"
      >
        {showAuthor && flowVersion.updatedByUser && (
          <UserAvatar
            size={28}
            withoutBorder={true}
            name={author ?? ''}
            email={flowVersion.updatedByUser.email}
          />
        )}
        <div className="flex min-w-0 grow flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="whitespace-nowrap text-sm font-medium text-gray-12 tabular-nums">
              {t('Version #{number}', { number: flowVersionNumber })}
            </span>
            {isDraft && (
              <StatusBadge status={FlowVersionStatus.DRAFT} text={t('Draft')} />
            )}
            {waitingForApproval && (
              <StatusBadge
                status={FlowVersionStatus.WAITING_FOR_APPROVAL}
                text={t('Waiting for approval')}
              />
            )}
            {isPublished && (
              <StatusBadge
                status={FlowVersionStatus.PUBLISHED}
                text={t('Published')}
              />
            )}
            {selected && (
              <span className="text-xs text-gray-11">{t('Viewing')}</span>
            )}
            {flowVersionNumber === 1 && (
              <FlowCreatedByBadge createdBy={createdBy} />
            )}
          </div>
          <div className="flex min-w-0 items-center gap-1 text-xs text-gray-11">
            {showAuthor && author && (
              <>
                <TextWithTooltip tooltipMessage={author}>
                  <span className="min-w-12 truncate">{author}</span>
                </TextWithTooltip>
                <span aria-hidden>·</span>
              </>
            )}
            <FormattedDate
              date={new Date(flowVersion.created)}
              includeTime={true}
              className="shrink-0 tabular-nums select-none cursor-default"
            />
          </div>
        </div>
        <DropdownMenu
          onOpenChange={(open) => setDropdownMenuOpen(open)}
          open={dropdownMenuOpen}
        >
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              disabled={isPending}
              size="icon-xs"
              className="text-gray-11"
              data-testid="flow-version-menu"
              aria-label={t('More actions')}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-44" align="end">
            <DropdownMenuItem onClick={() => viewVersion(flowVersion)}>
              <Eye className="size-4" />
              <span>{t('View')}</span>
            </DropdownMenuItem>
            {!isDraft && (
              <OverwriteDraftDialog
                versionNumber={flowVersionNumber.toString()}
                versionId={flowVersion.id}
                onConfirm={() => {
                  setDropdownMenuOpen(false);
                }}
              >
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                  }}
                  disabled={!userHasPermissionToWriteFlow}
                >
                  <Pencil className="size-4" />
                  <span>{t('Use as draft')}</span>
                </DropdownMenuItem>
              </OverwriteDraftDialog>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </CardListItem>
    );
  },
);

FlowVersionDetailsCard.displayName = 'FlowVersionDetailsCard';
export { FlowVersionDetailsCard };

type FlowVersionDetailsCardProps = {
  flowVersion: FlowVersionMetadata;
  selected: boolean;
  publishedVersionId: string | undefined | null;
  flowVersionNumber: number;
  createdBy: FlowCreator | null | undefined;
  waitingForApproval: boolean;
};
