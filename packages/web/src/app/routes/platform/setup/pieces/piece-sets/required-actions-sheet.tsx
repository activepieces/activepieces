import { unique } from '@activepieces/core-utils';
import {
  ComponentSelection,
  PieceSet,
  RequiredActionsMode,
  UpdatePieceSetRequestBody,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  CircleAlert,
  CircleHelp,
  Eye,
  ListChecks,
  Loader2,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Trans } from 'react-i18next';

import { adminLayout, AdminEmpty } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { pieceSetMutations, pieceSetUtils } from '@/features/piece-sets';
import { PieceIcon } from '@/features/pieces';
import { cn } from '@/lib/utils';

import { AddRequiredActionsStep } from './add-required-actions-step';
import { usePieceSetAssignedProjects } from './piece-set-projects-sheet';
import {
  RequiredActionGroup,
  useRequiredActionsGroupedByPiece,
} from './use-required-actions-grouped-by-piece';

export const RequiredActionsSheet = ({
  pieceSet,
  open,
  onOpenChange,
}: {
  pieceSet: PieceSet;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(adminLayout.sheet.md, 'flex flex-col gap-0 p-0')}
      >
        <RequiredActionsSheetBody
          key={open ? 'open' : 'closed'}
          pieceSet={pieceSet}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
};
RequiredActionsSheet.displayName = 'RequiredActionsSheet';

export function useRequiredActionsSummary(pieceSet: PieceSet): string {
  const { mode, actions } = pieceSet.config.requiredActions;
  const { requiredActionsGroupedByPiece } = useRequiredActionsGroupedByPiece({
    actions,
  });
  const rows = toRequiredActionRows(requiredActionsGroupedByPiece);
  if (rows.length === 0) {
    return t('None');
  }
  if (rows.length === 1) {
    return t('Every flow must use {action}', {
      action: formatActionLabel(rows[0]),
    });
  }
  return mode === RequiredActionsMode.ALL
    ? t('Every flow must use all {count} actions', { count: rows.length })
    : t('Every flow must use at least one of {count} actions', {
        count: rows.length,
      });
}

function RequiredActionsSheetBody({
  pieceSet,
  onClose,
}: {
  pieceSet: PieceSet;
  onClose: () => void;
}) {
  const saved = pieceSet.config.requiredActions;
  const [mode, setMode] = useState(saved.mode);
  const [actions, setActions] = useState(() => withoutEmpty(saved.actions));
  const [step, setStep] = useState<'list' | 'add'>('list');
  const { mutate: updateSet, isPending } =
    pieceSetMutations.useUpdatePieceSet();
  const { requiredActionsGroupedByPiece, isLoading, isLoadingError, refetch } =
    useRequiredActionsGroupedByPiece({ actions });
  const rows = toRequiredActionRows(requiredActionsGroupedByPiece);
  const turnedOnCount = countActionsOffInSet({ pieceSet, actions });

  const isDirty =
    mode !== saved.mode ||
    !haveSameActions(withoutEmpty(saved.actions), actions);

  const removeAction = (row: RequiredActionRow) =>
    setActions((current) =>
      withoutEmpty({
        ...current,
        [row.pieceName]: (current[row.pieceName] ?? []).filter(
          (name) => name !== row.actionName,
        ),
      }),
    );

  const save = () =>
    updateSet(
      {
        id: pieceSet.id,
        request: buildSaveRequest({ pieceSet, mode, actions }),
      },
      { onSuccess: onClose },
    );

  if (step === 'add') {
    return (
      <AddRequiredActionsStep
        pieceSet={pieceSet}
        requiredActions={actions}
        onBack={() => setStep('list')}
        onAdd={(picked) => {
          setActions((current) => mergeActions(current, picked));
          setStep('list');
        }}
      />
    );
  }

  return (
    <>
      <RequiredActionsSheetHeader pieceSet={pieceSet} />
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 pb-6">
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="size-6 animate-spin text-gray-11" />
          </div>
        ) : isLoadingError ? (
          <DataFetchErrorState
            entity={t('required actions')}
            onRetry={refetch}
          />
        ) : rows.length === 0 ? (
          <AdminEmpty
            icon={<ListChecks />}
            title={t('No required actions')}
            description={
              mode === RequiredActionsMode.ALL
                ? t(
                    'Choose actions that flows in projects assigned to this set must include before they can publish.',
                  )
                : t(
                    'Choose actions that flows in projects assigned to this set must include at least one of before they can publish.',
                  )
            }
            action={
              <Button variant="outline" onClick={() => setStep('add')}>
                <Plus />
                {t('Add a required action')}
              </Button>
            }
          />
        ) : (
          <>
            <StaleRequiredActionsStatus rows={rows} />
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-base font-semibold">
                  {t('Required in every flow')}
                </span>
                <ModeHelpTooltip />
              </div>
              {rows.length > 1 && (
                <Tabs
                  value={mode}
                  onValueChange={(value) =>
                    setMode(
                      value === RequiredActionsMode.ALL
                        ? RequiredActionsMode.ALL
                        : RequiredActionsMode.ANY,
                    )
                  }
                >
                  <TabsList className="w-full">
                    <TabsTrigger
                      value={RequiredActionsMode.ALL}
                      className="flex-1"
                    >
                      {t('All actions below')}
                    </TabsTrigger>
                    <TabsTrigger
                      value={RequiredActionsMode.ANY}
                      className="flex-1"
                    >
                      {t('At least one action below')}
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              )}
            </div>
            <div className="flex flex-col gap-2.5">
              {rows.length > 1 && (
                <span className="text-base font-semibold">{t('Actions')}</span>
              )}
              <div className="flex flex-col divide-y rounded-lg border">
                {rows.map((row) => (
                  <RequiredActionListRow
                    key={`${row.pieceName}/${row.actionName}`}
                    row={row}
                    onRemove={() => removeAction(row)}
                  />
                ))}
                <button
                  type="button"
                  className="flex items-center gap-3 px-4 py-3.5 text-left text-sm font-medium text-accent-11 hover:bg-gray-2"
                  onClick={() => setStep('add')}
                >
                  <span className="flex size-6.25 shrink-0 items-center justify-center">
                    <Plus className="size-4" />
                  </span>
                  {t('Add a required action')}
                </button>
              </div>
            </div>
          </>
        )}
        {turnedOnCount > 0 && (
          <div className="flex items-center gap-2.5 text-sm text-gray-11">
            <CircleAlert className="size-4.5 shrink-0 text-warning-11" />
            <span>
              {t(
                '{count, plural, one {Saving turns on # action that is off in this set.} other {Saving turns on # actions that are off in this set.}}',
                { count: turnedOnCount },
              )}
            </span>
          </div>
        )}
        <div className="flex items-center gap-2.5 rounded-lg bg-gray-2 px-4 py-3 text-sm text-gray-11">
          <Eye className="size-4 shrink-0" />
          <span>{t('Checked at publish. Live flows keep running.')}</span>
        </div>
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-4">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isPending}
        >
          {t('Cancel')}
        </Button>
        <Button
          type="button"
          disabled={!isDirty || isPending}
          loading={isPending}
          onClick={save}
        >
          {t('Save')}
        </Button>
      </div>
    </>
  );
}

function RequiredActionsSheetHeader({ pieceSet }: { pieceSet: PieceSet }) {
  const { projects, isLoading } = usePieceSetAssignedProjects(pieceSet);
  return (
    <SheetHeader className="shrink-0 flex-row items-center gap-3.5 space-y-0 px-6 pb-6 pr-12 pt-6">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border bg-gray-1">
        <ShieldCheck className="size-5 text-accent-11" />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <SheetTitle className="text-lg">{t('Required actions')}</SheetTitle>
        <SheetDescription className="truncate">
          {isLoading
            ? pieceSet.name
            : t('{setName} · {projects}', {
                setName: pieceSet.name,
                projects: pieceSetUtils.summarizeProjectNames(
                  projects.map((project) => project.displayName),
                ),
              })}
        </SheetDescription>
      </div>
    </SheetHeader>
  );
}

function ModeHelpTooltip() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-gray-11"
          aria-label={t('How required actions work')}
        >
          <CircleHelp className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="end" className="max-w-xs">
        <div className="flex flex-col gap-1.5">
          <p>
            <Trans
              i18nKey="<b>All actions below:</b> each flow uses every action in the list."
              components={{ b: <span className="font-semibold" /> }}
            />
          </p>
          <p>
            <Trans
              i18nKey="<b>At least one action below:</b> each flow uses one or more actions from the list."
              components={{ b: <span className="font-semibold" /> }}
            />
          </p>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

function RequiredActionListRow({
  row,
  onRemove,
}: {
  row: RequiredActionRow;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <PieceIcon
        size="xs"
        border={false}
        displayName={row.pieceDisplayName}
        logoUrl={row.logoUrl}
        showTooltip={false}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{row.displayName}</span>
        <span
          className={cn(
            'truncate text-xs',
            row.notInLatestPieceVersion ? 'text-warning-11' : 'text-gray-11',
          )}
        >
          {row.notInLatestPieceVersion
            ? t('{pieceName} · no longer in the piece', {
                pieceName: row.pieceDisplayName,
              })
            : row.pieceDisplayName}
        </span>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-gray-11"
        aria-label={t('Remove')}
        onClick={onRemove}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}

function StaleRequiredActionsStatus({ rows }: { rows: RequiredActionRow[] }) {
  const staleRows = rows.filter((row) => row.notInLatestPieceVersion);
  if (staleRows.length === 0) {
    return null;
  }
  const pieceNames = new Set(staleRows.map((row) => row.pieceDisplayName));
  const message =
    pieceNames.size === 1
      ? t(
          '{count, plural, one {# required action no longer exists in {piece}.} other {# required actions no longer exist in {piece}.}}',
          { count: staleRows.length, piece: staleRows[0].pieceDisplayName },
        )
      : t(
          '{count, plural, one {# required action no longer exists in its piece.} other {# required actions no longer exist in their pieces.}}',
          { count: staleRows.length },
        );
  return (
    <div className="flex items-center gap-2 text-sm text-gray-11">
      <CircleAlert className="size-4.5 shrink-0 text-warning-11" />
      <span>{message}</span>
    </div>
  );
}

function toRequiredActionRows(
  groups: RequiredActionGroup[],
): RequiredActionRow[] {
  return groups.flatMap((group) =>
    group.actions.map((action) => ({
      pieceName: group.pieceName,
      actionName: action.name,
      pieceDisplayName: group.displayName,
      logoUrl: group.logoUrl,
      displayName: action.displayName,
      notInLatestPieceVersion: action.notInLatestPieceVersion,
    })),
  );
}

function countActionsOffInSet({
  pieceSet,
  actions,
}: {
  pieceSet: PieceSet;
  actions: Record<string, string[]>;
}): number {
  const { selectedActions } = pieceSet.config;
  return Object.entries(actions).reduce((total, [pieceName, actionNames]) => {
    const selected = selectedActions[pieceName];
    if (selected === undefined) {
      return total;
    }
    return (
      total + actionNames.filter((name) => !selected.includes(name)).length
    );
  }, 0);
}

function formatActionLabel(row: RequiredActionRow): string {
  return t('{pieceName}: {actionName}', {
    pieceName: row.pieceDisplayName,
    actionName: row.displayName,
  });
}

function withoutEmpty(
  actions: Record<string, string[]>,
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(actions).filter(([, names]) => names.length > 0),
  );
}

function mergeActions(
  current: Record<string, string[]>,
  added: Record<string, string[]>,
): Record<string, string[]> {
  const merged = { ...current };
  for (const [pieceName, actionNames] of Object.entries(added)) {
    merged[pieceName] = unique([...(merged[pieceName] ?? []), ...actionNames]);
  }
  return withoutEmpty(merged);
}

function haveSameActions(
  a: Record<string, string[]>,
  b: Record<string, string[]>,
): boolean {
  const pieceNames = unique([...Object.keys(a), ...Object.keys(b)]);
  return pieceNames.every((pieceName) => {
    const left = a[pieceName] ?? [];
    const right = b[pieceName] ?? [];
    return (
      left.length === right.length && left.every((name) => right.includes(name))
    );
  });
}

function buildSaveRequest({
  pieceSet,
  mode,
  actions,
}: {
  pieceSet: PieceSet;
  mode: RequiredActionsMode;
  actions: Record<string, string[]>;
}): UpdatePieceSetRequestBody {
  const { requiredActions, selectedActions } = pieceSet.config;
  const pieceNames = unique([
    ...Object.keys(requiredActions.actions),
    ...Object.keys(actions),
  ]);
  const requiredActionsRequest = {
    mode,
    actions: Object.fromEntries(
      pieceNames.map((pieceName) => [pieceName, actions[pieceName] ?? []]),
    ),
  };
  const actionsToTurnOn = Object.entries(actions).flatMap(
    ([pieceName, actionNames]): [string, ComponentSelection][] => {
      const selected = selectedActions[pieceName];
      if (
        selected === undefined ||
        actionNames.every((name) => selected.includes(name))
      ) {
        return [];
      }
      return [
        [
          pieceName,
          { mode: 'selected', selected: unique([...selected, ...actionNames]) },
        ],
      ];
    },
  );
  if (actionsToTurnOn.length === 0) {
    return { requiredActions: requiredActionsRequest };
  }
  return {
    actions: Object.fromEntries(actionsToTurnOn),
    requiredActions: requiredActionsRequest,
  };
}

type RequiredActionRow = {
  pieceName: string;
  actionName: string;
  pieceDisplayName: string;
  logoUrl: string | undefined;
  displayName: string;
  notInLatestPieceVersion: boolean;
};
