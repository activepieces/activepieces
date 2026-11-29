import { PieceMetadataModelSummary } from '@activepieces/pieces-framework';
import { isPieceVisible, PieceSet } from '@activepieces/shared';
import { t } from 'i18next';
import {
  CircleCheck,
  Copy,
  MoreHorizontal,
  Package,
  Pencil,
  Trash2,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { adminLayout } from '@/app/components/admin';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  pieceSetMutations,
  pieceSetQueries,
  pieceSetUtils,
} from '@/features/piece-sets';
import { piecesHooks } from '@/features/pieces';
import { getProjectName } from '@/features/projects';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { DuplicatePieceSetDialog } from './duplicate-piece-set-dialog';
import { EditPieceSetDialog } from './edit-piece-set-dialog';

export const PieceSetActionsMenu = ({ pieceSet }: { pieceSet: PieceSet }) => {
  const [openDialog, setOpenDialog] = useState<OpenDialog>(null);
  const closeDialog = (open: boolean) => {
    if (!open) {
      setOpenDialog(null);
    }
  };

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            aria-label={t('More actions')}
            data-testid="piece-set-actions-menu"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            {...adminControl(AdminControl.PIECE_SETS_EDIT_OPEN)}
            onSelect={() => setOpenDialog('edit')}
          >
            <Pencil />
            {t('Edit set')}
          </DropdownMenuItem>
          <DropdownMenuItem
            {...adminControl(AdminControl.PIECE_SETS_DUPLICATE_OPEN)}
            onSelect={() => setOpenDialog('duplicate')}
          >
            <Copy />
            {t('Duplicate')}
          </DropdownMenuItem>
          {!pieceSet.isDefault && (
            <DropdownMenuItem
              {...adminControl(AdminControl.PIECE_SETS_DELETE_OPEN)}
              variant="destructive"
              onSelect={() => setOpenDialog('delete')}
            >
              <Trash2 />
              {t('Delete set')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <EditPieceSetDialog
        open={openDialog === 'edit'}
        onOpenChange={closeDialog}
        id={pieceSet.id}
        currentName={pieceSet.name}
        currentKey={pieceSet.key ?? null}
      />
      <DuplicatePieceSetDialog
        open={openDialog === 'duplicate'}
        onOpenChange={closeDialog}
        sourceId={pieceSet.id}
        sourceName={pieceSet.name}
      />
      {openDialog === 'delete' && (
        <DeletePieceSetDialog pieceSet={pieceSet} onOpenChange={closeDialog} />
      )}
    </>
  );
};

const DeletePieceSetDialog = ({
  pieceSet,
  onOpenChange,
}: {
  pieceSet: PieceSet;
  onOpenChange: (open: boolean) => void;
}) => {
  const navigate = useNavigate();
  const { mutateAsync: deleteSet } = pieceSetMutations.useDeletePieceSet();
  const { data: defaultSet, isLoading: isDefaultLoading } =
    pieceSetQueries.useDefaultPieceSet();
  const { projects, isLoading: isProjectsLoading } =
    pieceSetQueries.usePlatformProjects();
  const assignedNames = projects
    .filter((project) => pieceSetUtils.isProjectInSet({ pieceSet, project }))
    .map((project) => getProjectName(project));
  const defaultName = defaultSet?.name ?? t('the default set');
  const { pieces, isLoading: isPiecesLoading } = piecesHooks.usePieces({
    includeHidden: true,
    isTableQuery: true,
    skipProjectFilter: true,
  });
  const isLoading = isDefaultLoading || isProjectsLoading || isPiecesLoading;

  return (
    <ConfirmationDeleteDialog
      open
      onOpenChange={onOpenChange}
      title={t('Delete {name}?', { name: pieceSet.name })}
      message={movedProjectsMessage({
        names: assignedNames,
        defaultName,
      })}
      details={
        <div className="flex flex-col divide-y rounded-lg border">
          {assignedNames.length > 0 && (
            <ImpactRow
              icon={<Package className="size-4 text-accent-11" />}
              title={t(
                "{count, plural, =2 {Both projects get {name}'s pieces and rules} one {The project gets {name}'s pieces and rules} other {All # projects get {name}'s pieces and rules}}",
                { count: assignedNames.length, name: defaultName },
              )}
              description={
                defaultSet
                  ? defaultSetRules({
                      defaultSet,
                      pieceSet,
                      pieces: pieces ?? [],
                    })
                  : null
              }
            />
          )}
          <ImpactRow
            icon={<CircleCheck className="size-4 text-success-11" />}
            title={t('Live flows keep running')}
            description={t(
              'Nothing stops. Only what builders can pick changes.',
            )}
          />
        </div>
      }
      entityName={t('Piece Set')}
      buttonText={t('Delete set')}
      isDanger
      confirmDisabled={isLoading}
      controlId={AdminControl.PIECE_SETS_DELETE_CONFIRM}
      contentClassName={adminLayout.dialog.sm}
      mutationFn={async () => {
        await deleteSet(pieceSet.id);
        navigate('/platform/pieces/piece-sets');
      }}
    />
  );
};

const ImpactRow = ({
  icon,
  title,
  description,
}: {
  icon: ReactNode;
  title: string;
  description: string | null;
}) => (
  <div className="flex items-start gap-3 px-4 py-3">
    <span className="flex h-5 shrink-0 items-center">{icon}</span>
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-sm font-medium text-gray-12">{title}</span>
      {description && (
        <span className="text-xs text-gray-11">{description}</span>
      )}
    </div>
  </div>
);

function movedProjectsMessage({
  names,
  defaultName,
}: {
  names: string[];
  defaultName: string;
}): string {
  if (names.length === 0) {
    return t('No projects use this set.');
  }
  if (names.length === 1) {
    return t('{project} moves to {name}.', {
      project: names[0],
      name: defaultName,
    });
  }
  if (names.length === 2) {
    return t('{first} and {second} move to {name}.', {
      first: names[0],
      second: names[1],
      name: defaultName,
    });
  }
  return t('{count} projects move to {name}.', {
    count: names.length,
    name: defaultName,
  });
}

function defaultSetRules({
  defaultSet,
  pieceSet,
  pieces,
}: {
  defaultSet: PieceSet;
  pieceSet: PieceSet;
  pieces: PieceMetadataModelSummary[];
}): string {
  const requiredCount = pieceSetUtils.requiredActionsCount(defaultSet);
  const required =
    requiredCount === 0
      ? t('No required actions')
      : t(
          '{count, plural, one {# required action} other {# required actions}}',
          { count: requiredCount },
        );
  return t('{pieces}. {requiredActions}.', {
    pieces: t(
      '{count, plural, one {# piece} other {# pieces}} instead of {current}',
      {
        count: countVisiblePieces({ pieceSet: defaultSet, pieces }),
        current: countVisiblePieces({ pieceSet, pieces }),
      },
    ),
    requiredActions: required,
  });
}

function countVisiblePieces({
  pieceSet,
  pieces,
}: {
  pieceSet: PieceSet;
  pieces: PieceMetadataModelSummary[];
}): number {
  return pieces.filter((piece) =>
    isPieceVisible({ pieces: pieceSet.config.pieces, name: piece.name }),
  ).length;
}

type OpenDialog = 'edit' | 'duplicate' | 'delete' | null;
