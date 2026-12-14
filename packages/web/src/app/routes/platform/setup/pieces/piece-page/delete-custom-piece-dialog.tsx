import { PieceMetadataModel } from '@activepieces/pieces-framework';
import { PieceUsageFlow } from '@activepieces/shared';
import i18next, { t } from 'i18next';
import { Code, Package } from 'lucide-react';
import { ReactNode } from 'react';

import { adminLayout } from '@/app/components/admin';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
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
import { pieceUsageQueries } from '@/features/piece-sets';
import { piecesApi } from '@/features/pieces';
import { AdminControl } from '@/lib/admin-control';

import { piecesV5Queries, piecesV5Utils } from '../pieces-v5-api';

export function DeleteCustomPieceDialog({
  piece,
  pieceId,
  open,
  onOpenChange,
  onDeleted,
}: {
  piece: PieceMetadataModel;
  pieceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const { data, isLoading } = pieceUsageQueries.usePieceUsage({
    pieceName: piece.name,
    enabled: open,
  });
  const { data: sets } = piecesV5Queries.useAllPieceSets();
  const flows = data?.flows ?? [];
  const title = t('Delete {piece}?', { piece: piece.displayName });

  if (open && (isLoading || flows.length > 0)) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className={adminLayout.dialog.sm}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {!isLoading && (
              <DialogDescription>
                {t('Remove {piece} from these flows first.', {
                  piece: piece.displayName,
                })}
              </DialogDescription>
            )}
          </DialogHeader>
          {isLoading ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ) : (
            <div className="flex flex-col rounded-lg border">
              <ImpactRow
                icon={<Package className="size-4 text-accent-11" />}
                title={t(
                  'Used in {count, plural, one {# flow} other {# flows}}',
                  { count: flows.length },
                )}
              >
                <p className="text-xs text-gray-11">
                  {t('Builders in {projects} need to replace the step.', {
                    projects: formatList(projectNames(flows)),
                  })}
                </p>
                <ul className="mt-1 flex max-h-40 flex-col gap-0.5 overflow-y-auto">
                  {flows.map((flow) => (
                    <li key={flow.id} className="truncate text-xs text-gray-11">
                      {`${flow.displayName} · ${flow.projectName}`}
                    </li>
                  ))}
                </ul>
              </ImpactRow>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t('Close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const { shared, projectSpecific } = piecesV5Utils.splitSets(
    piecesV5Utils.setsIncludingPiece({
      sets: sets ?? [],
      pieceName: piece.name,
    }),
  );
  const setNames = [
    ...shared.map((set) => set.name),
    ...(projectSpecific.length > 0
      ? [
          t(
            '{count, plural, one {# project-specific set} other {# project-specific sets}}',
            { count: projectSpecific.length },
          ),
        ]
      : []),
  ];

  return (
    <ConfirmationDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      showToast
      entityName={piece.displayName}
      successVerb="deleted"
      errorTitle={t("Couldn't delete piece")}
      controlId={AdminControl.PIECES_DELETE_CONFIRM}
      contentClassName={adminLayout.dialog.sm}
      message={t("{piece} leaves every set. Deleting can't be undone.", {
        piece: piece.displayName,
      })}
      details={
        <div className="flex flex-col rounded-lg border">
          <ImpactRow
            icon={<Code className="size-4 text-gray-11" />}
            title={t("Builders can't add {piece} any more", {
              piece: piece.displayName,
            })}
          >
            {setNames.length > 0 && (
              <p className="text-xs text-gray-11">
                {t('{piece} disappears from {sets}.', {
                  piece: piece.displayName,
                  sets: formatList(setNames),
                })}
              </p>
            )}
          </ImpactRow>
        </div>
      }
      buttonText={t('Delete piece')}
      mutationFn={async () => {
        await piecesApi.delete(pieceId);
        onDeleted();
      }}
    />
  );
}

function ImpactRow({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-3.5 py-3">
      <span className="flex h-5 shrink-0 items-center">{icon}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-gray-12">{title}</span>
        {children}
      </div>
    </div>
  );
}

function projectNames(flows: PieceUsageFlow[]): string[] {
  return [...new Set(flows.map((flow) => flow.projectName))].filter(Boolean);
}

function formatList(items: string[]): string {
  return new Intl.ListFormat(i18next.language, {
    style: 'long',
    type: 'conjunction',
  }).format(items);
}
