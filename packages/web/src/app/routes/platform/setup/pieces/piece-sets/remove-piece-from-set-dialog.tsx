import { PieceSet } from '@activepieces/shared';
import { t } from 'i18next';
import { CircleAlert, ShieldCheck } from 'lucide-react';
import { useMemo } from 'react';

import { adminLayout } from '@/app/components/admin';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { pieceSetMutations, pieceUsageQueries } from '@/features/piece-sets';

import { pieceSetInclusionUtils } from './piece-set-inclusion-utils';
import {
  summarizeProjects,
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={adminLayout.dialog.sm}>
        {open && (
          <RemovePieceFromSetContent
            onCancel={() => onOpenChange(false)}
            onRemoved={onRemoved}
            pieceSet={pieceSet}
            pieceName={pieceName}
            pieceDisplayName={pieceDisplayName}
            requiredActions={requiredActions}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RemovePieceFromSetContent({
  onCancel,
  onRemoved,
  pieceSet,
  pieceName,
  pieceDisplayName,
  requiredActions,
}: Omit<RemovePieceFromSetDialogProps, 'open' | 'onOpenChange'> & {
  onCancel: () => void;
}) {
  const { mutate: updatePieceSet, isPending } =
    pieceSetMutations.useUpdatePieceSet();
  const { projects, isLoading: isLoadingProjects } =
    usePieceSetAssignedProjects(pieceSet);
  const usageQuery = pieceUsageQueries.usePieceUsage({
    pieceName,
    enabled: true,
  });
  const liveFlowsInSet = useMemo(() => {
    const projectIds = new Set(projects.map((project) => project.id));
    return (usageQuery.data?.flows ?? []).filter(
      (flow) => flow.published && projectIds.has(flow.projectId),
    );
  }, [projects, usageQuery.data]);
  const isLoadingFlows = usageQuery.isLoading || isLoadingProjects;
  const showFlowsRow = isLoadingFlows || liveFlowsInSet.length > 0;
  const showRequiredRow = requiredActions.length > 0;

  const remove = () => {
    updatePieceSet(
      {
        id: pieceSet.id,
        request: {
          pieces: pieceSetInclusionUtils.setPiecesIncluded({
            pieces: pieceSet.config.pieces,
            pieceNames: [pieceName],
            included: false,
          }),
        },
      },
      { onSuccess: onRemoved },
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {t('Remove {piece} from {set}?', {
            piece: pieceDisplayName,
            set: pieceSet.name,
          })}
        </DialogTitle>
        {!isLoadingProjects && projects.length > 0 && (
          <DialogDescription>
            {projects.length <= 2
              ? t('{projects} will lose {piece}.', {
                  projects: summarizeProjects(projects),
                  piece: pieceDisplayName,
                })
              : t('projectsWillLosePiece', {
                  count: projects.length,
                  piece: pieceDisplayName,
                })}
          </DialogDescription>
        )}
      </DialogHeader>
      {(showRequiredRow || showFlowsRow) && (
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
                  actions: requiredActions
                    .map((action) => `"${action.displayName}"`)
                    .join(', '),
                })}
              </p>
            </ImpactRow>
          )}
          {showFlowsRow &&
            (isLoadingFlows ? (
              <div className="flex flex-col gap-2 px-3.5 py-3">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-64" />
              </div>
            ) : (
              <ImpactRow
                icon={<CircleAlert className="size-4 text-warning-11" />}
                title={t(
                  '{count, plural, one {# live flow uses {piece}} other {# live flows use {piece}}}',
                  { count: liveFlowsInSet.length, piece: pieceDisplayName },
                )}
              >
                <p className="text-xs text-gray-11">
                  {t("The flows keep running. New steps can't use {piece}.", {
                    piece: pieceDisplayName,
                  })}
                </p>
              </ImpactRow>
            ))}
        </div>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
        >
          {t('Cancel')}
        </Button>
        <Button
          type="button"
          variant="destructive"
          onClick={remove}
          loading={isPending}
          disabled={isLoadingFlows}
        >
          {t('Remove {piece}', { piece: pieceDisplayName })}
        </Button>
      </DialogFooter>
    </>
  );
}

function ImpactRow({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-3.5 py-3">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-medium">{title}</p>
        {children}
      </div>
    </div>
  );
}

type RemovePieceFromSetDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRemoved: () => void;
  pieceSet: PieceSet;
  pieceName: string;
  pieceDisplayName: string;
  requiredActions: { name: string; displayName: string }[];
};
