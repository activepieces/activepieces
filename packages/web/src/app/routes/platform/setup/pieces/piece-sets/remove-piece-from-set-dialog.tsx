import { PieceSet } from '@activepieces/shared';
import { t } from 'i18next';
import { CircleAlert, ShieldCheck } from 'lucide-react';

import { adminLayout, ImpactRow } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { pieceSetMutations } from '@/features/piece-sets';
import { formatUtils } from '@/lib/format-utils';

import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';
import {
  LiveFlowsInSet,
  useLiveFlowsInSet,
  usePieceSetAssignedProjects,
} from './piece-set-projects-sheet';

export function RemovePieceFromSetDialog({
  open,
  onOpenChange,
  onRemoved,
  pieceSet,
  pieceName,
  pieceDisplayName,
  requiredActions,
}: RemovePieceFromSetDialogProps) {
  const { mutateAsync: updatePieceSet } = pieceSetMutations.useUpdatePieceSet({
    meta: {
      inlineError: true,
      success: { verb: 'removed', name: pieceDisplayName },
    },
  });
  const { projects, isLoading: isLoadingProjects } =
    usePieceSetAssignedProjects(pieceSet);
  const liveFlows = useLiveFlowsInSet({
    pieceName,
    pieceSet,
    enabled: open,
  });

  return (
    <ConfirmationDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      contentClassName={adminLayout.dialog.sm}
      title={t('Remove {piece} from {set}?', {
        piece: pieceDisplayName,
        set: pieceSet.name,
      })}
      message={
        !isLoadingProjects &&
        projects.length > 0 &&
        describeProjectsLosingPiece({
          projectNames: projects.map((project) => project.displayName),
          pieceDisplayName,
        })
      }
      details={
        <RemovalImpact
          pieceDisplayName={pieceDisplayName}
          requiredActions={requiredActions}
          liveFlows={liveFlows}
        />
      }
      errorTitle={t("Couldn't save changes")}
      buttonText={t('Remove {piece}', { piece: pieceDisplayName })}
      confirmDisabled={liveFlows.isLoading || liveFlows.isError}
      mutationFn={async () => {
        await updatePieceSet({
          id: pieceSet.id,
          request: {
            pieces: pieceSetInclusionUtils.setPiecesIncluded({
              pieces: pieceSet.config.pieces,
              pieceNames: [pieceName],
              included: false,
            }),
          },
        });
        onRemoved();
      }}
    />
  );
}

function RemovalImpact({
  pieceDisplayName,
  requiredActions,
  liveFlows,
}: {
  pieceDisplayName: string;
  requiredActions: RequiredActionSummary[];
  liveFlows: LiveFlowsInSet;
}) {
  const showRequiredRow = requiredActions.length > 0;
  const showFlowsRow =
    liveFlows.isLoading || liveFlows.isError || liveFlows.flows.length > 0;
  if (!showRequiredRow && !showFlowsRow) {
    return null;
  }
  return (
    <div className="flex flex-col rounded-lg border divide-y">
      {showRequiredRow && (
        <ImpactRow
          icon={<ShieldCheck className="size-4 text-accent-11" />}
          title={t('pieceRequiredActionsGoToo', {
            count: requiredActions.length,
            piece: pieceDisplayName,
          })}
        >
          <p className="text-xs text-gray-11">
            {t('Flows can publish without {actions}.', {
              actions: formatUtils.formatList(
                requiredActions.map((action) => action.displayName),
              ),
            })}
          </p>
        </ImpactRow>
      )}
      {showFlowsRow && (
        <LiveFlowsImpact
          pieceDisplayName={pieceDisplayName}
          liveFlows={liveFlows}
        />
      )}
    </div>
  );
}

function LiveFlowsImpact({
  pieceDisplayName,
  liveFlows,
}: {
  pieceDisplayName: string;
  liveFlows: LiveFlowsInSet;
}) {
  if (liveFlows.isLoading) {
    return (
      <div className="flex flex-col gap-2 px-3.5 py-3">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-64" />
      </div>
    );
  }
  if (liveFlows.isError) {
    return (
      <DataFetchErrorState
        variant="inline"
        entity={t('affected projects and flows')}
        onRetry={liveFlows.refetch}
        className="px-3.5 py-2"
      />
    );
  }
  return (
    <ImpactRow
      icon={<CircleAlert className="size-4 text-warning-11" />}
      title={t(
        '{count, plural, one {# live flow uses {piece}} other {# live flows use {piece}}}',
        { count: liveFlows.flows.length, piece: pieceDisplayName },
      )}
    >
      <p className="text-xs text-gray-11">
        {t("The flows keep running. New steps can't use {piece}.", {
          piece: pieceDisplayName,
        })}
      </p>
    </ImpactRow>
  );
}

function describeProjectsLosingPiece({
  projectNames,
  pieceDisplayName,
}: {
  projectNames: string[];
  pieceDisplayName: string;
}): string {
  if (projectNames.length <= 2) {
    return t('{projects} will lose {piece}.', {
      projects: formatUtils.formatList(projectNames),
      piece: pieceDisplayName,
    });
  }
  return t('projectsWillLosePiece', {
    count: projectNames.length,
    piece: pieceDisplayName,
  });
}

type RequiredActionSummary = { name: string; displayName: string };

type RemovePieceFromSetDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRemoved: () => void;
  pieceSet: PieceSet;
  pieceName: string;
  pieceDisplayName: string;
  requiredActions: RequiredActionSummary[];
};
