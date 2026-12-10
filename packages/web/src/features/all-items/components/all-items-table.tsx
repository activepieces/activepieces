import { t } from 'i18next';
import {
  Copy,
  CornerUpLeft,
  Download,
  MoreHorizontal,
  Pencil,
  Share2,
  Star,
  Table2,
  Trash2,
  Workflow,
} from 'lucide-react';
import { ReactNode } from 'react';
import { toast } from 'sonner';

import { ApAvatar } from '@/components/custom/ap-avatar';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { LogoPlate } from '@/components/custom/logo-plate';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { FlowStatusToggle, ShareTemplateDialog } from '@/features/flows';
import { PieceIconList, piecesHooks } from '@/features/pieces';
import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { allItemsHooks } from '../hooks/use-all-items';
import { AllItemsActions } from '../hooks/use-all-items-actions';
import { AllItemsPins } from '../hooks/use-all-items-pins';
import { AllItemsEntry, allItemsEntries } from '../lib/all-items-entries';
import { flowStepUtils } from '../lib/flow-steps';
import { projectLook } from '../lib/project-look';

export function AllItemsTable({
  entries,
  selected,
  onToggle,
  onToggleAll,
  onOpen,
  onRename,
  onMove,
  actions,
  pins,
  canEdit,
}: {
  entries: AllItemsEntry[];
  selected: Set<string>;
  onToggle: (key: string) => void;
  onToggleAll: () => void;
  onOpen: (entry: AllItemsEntry) => void;
  onRename: (entry: AllItemsEntry) => void;
  onMove: (entry: AllItemsEntry) => void;
  actions: AllItemsActions;
  pins: AllItemsPins;
  canEdit: (entry: AllItemsEntry) => boolean;
}) {
  const picked = entries.filter((entry) =>
    selected.has(allItemsEntries.key(entry)),
  ).length;
  const allState =
    picked === 0 ? false : picked === entries.length ? true : 'indeterminate';
  return (
    <div
      data-testid="all-items-table"
      className="overflow-x-auto rounded-xl border border-gray-6"
    >
      <div className={TABLE_MIN_WIDTH}>
        <HeaderRow
          selectAll={
            <Checkbox
              checked={allState}
              onCheckedChange={onToggleAll}
              aria-label={t('Select all')}
            />
          }
        />
        {entries.map((entry) => (
          <AllItemsRow
            key={allItemsEntries.key(entry)}
            entry={entry}
            isSelected={selected.has(allItemsEntries.key(entry))}
            onToggle={() => onToggle(allItemsEntries.key(entry))}
            onOpen={() => onOpen(entry)}
            onRename={() => onRename(entry)}
            onMove={() => onMove(entry)}
            isPinned={pins.isPinned(entry)}
            onTogglePin={() => pins.toggle(entry)}
            actions={actions}
            canEdit={canEdit(entry)}
          />
        ))}
      </div>
    </div>
  );
}

export function AllItemsTableSkeleton({ kind }: { kind: AllItemsKind }) {
  return (
    <div
      data-testid="all-items-loading"
      aria-busy
      className="overflow-x-auto rounded-xl border border-gray-6"
    >
      <div className={TABLE_MIN_WIDTH}>
        <HeaderRow selectAll={<Skeleton className="size-4 rounded-sm" />} />
        {SKELETON_NAME_WIDTHS.map((nameWidth, index) => (
          <SkeletonRow key={index} kind={kind} nameWidth={nameWidth} />
        ))}
      </div>
    </div>
  );
}

function HeaderRow({ selectAll }: { selectAll: ReactNode }) {
  return (
    <div
      className={cn(
        ROW,
        'h-10 border-b border-gray-6 bg-gray-2 text-xs font-medium text-gray-11',
      )}
    >
      <span className="flex">{selectAll}</span>
      <span />
      <span>{t('Name')}</span>
      <span>{t('Details')}</span>
      <span>{t('Owner')}</span>
      <span>{t('Status')}</span>
      <span className="text-right">{t('Updated')}</span>
      <span />
    </div>
  );
}

function SkeletonRow({
  kind,
  nameWidth,
}: {
  kind: AllItemsKind;
  nameWidth: string;
}) {
  return (
    <div
      className={cn(ROW, 'h-14 border-b border-gray-5 last:border-b-0')}
      aria-hidden
    >
      <Skeleton className="size-4 rounded-sm" />
      <span />
      <span className="flex min-w-0 items-center gap-3 overflow-hidden">
        <Skeleton className="size-8 shrink-0 rounded-lg" />
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Skeleton className={cn('h-3.5 max-w-full', nameWidth)} />
          <Skeleton className="h-3 w-20 max-w-full" />
        </span>
      </span>
      {kind === 'flow' ? (
        <span className="flex items-center gap-1">
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className="size-5 rounded-full" />
        </span>
      ) : (
        <Skeleton className="h-3 w-10" />
      )}
      <span className="flex items-center gap-2">
        <Skeleton className="size-5 rounded-full" />
        <Skeleton className="h-3 w-20" />
      </span>
      {kind === 'flow' ? (
        <Skeleton className="h-5 w-9 rounded-full" />
      ) : (
        <Skeleton className="h-3 w-3" />
      )}
      <Skeleton className="ms-auto h-3 w-14" />
      <span />
    </div>
  );
}

function AllItemsRow({
  entry,
  isSelected,
  onToggle,
  onOpen,
  onRename,
  onMove,
  isPinned,
  onTogglePin,
  actions,
  canEdit,
}: {
  entry: AllItemsEntry;
  isSelected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onRename: () => void;
  onMove: () => void;
  isPinned: boolean;
  onTogglePin: () => void;
  actions: AllItemsActions;
  canEdit: boolean;
}) {
  const facts = allItemsEntries.facts(entry);
  const project = allItemsEntries.project(entry);
  return (
    <div
      data-testid="all-items-row"
      onClick={onOpen}
      className={cn(
        ROW,
        'group h-14 cursor-pointer border-b border-gray-5 transition-colors duration-150 last:border-b-0 hover:bg-gray-2',
        isSelected && 'bg-gray-2',
      )}
    >
      <span className="flex" onClick={(event) => event.stopPropagation()}>
        <Checkbox
          checked={isSelected}
          onCheckedChange={onToggle}
          aria-label={t('Select {name}', { name: facts.name })}
        />
      </span>
      <span className="flex" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          onClick={onTogglePin}
          aria-pressed={isPinned}
          aria-label={
            isPinned ? t('Remove from favorites') : t('Add to favorites')
          }
          className={cn(
            'rounded-md p-0.5 transition-colors duration-150 hover:bg-gray-3 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50',
            !isPinned &&
              'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
          )}
        >
          <Star
            className={cn(
              'size-4',
              isPinned
                ? 'fill-swatch-6-mark text-swatch-6-mark'
                : 'text-gray-11',
            )}
          />
        </button>
      </span>
      <span className="flex min-w-0 items-center gap-3">
        <ItemIcon entry={entry} />
        <span className="flex min-w-0 flex-col">
          <button
            type="button"
            data-testid="all-items-row-name"
            onClick={(event) => {
              event.stopPropagation();
              onOpen();
            }}
            className="truncate text-left text-sm font-medium text-gray-12 focus-visible:underline focus-visible:outline-none"
          >
            {facts.name}
          </button>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-gray-11">
            <span
              className="size-1.75 shrink-0 rounded-xs"
              style={{ backgroundColor: projectLook.color(project) }}
            />
            <span className="truncate">{projectLook.name(project)}</span>
          </span>
        </span>
      </span>
      <span className="flex min-w-0 items-center">
        <EntryDetails entry={entry} />
      </span>
      <span className="flex min-w-0 items-center overflow-hidden">
        {facts.ownerId ? (
          <ApAvatar id={facts.ownerId} includeAvatar includeName size="small" />
        ) : (
          <span className="text-xs text-gray-10">—</span>
        )}
      </span>
      <span
        className="flex items-center"
        onClick={(event) => event.stopPropagation()}
      >
        <EntryStatus entry={entry} />
      </span>
      <span className="text-right text-xs text-gray-11">
        {formatUtils.formatDateToAgo(new Date(facts.updated))}
      </span>
      <span
        className="flex justify-end"
        onClick={(event) => event.stopPropagation()}
      >
        <RowMenu
          entry={entry}
          onRename={onRename}
          onMove={onMove}
          actions={actions}
          canEdit={canEdit}
        />
      </span>
    </div>
  );
}

function RowMenu({
  entry,
  onRename,
  onMove,
  actions,
  canEdit,
}: {
  entry: AllItemsEntry;
  onRename: () => void;
  onMove: () => void;
  actions: AllItemsActions;
  canEdit: boolean;
}) {
  const name = allItemsEntries.facts(entry).name;
  const { embedState } = useEmbedding();
  const isFlow = entry.kind === 'flow';
  const canExport = !(isFlow && embedState.hideExportAndImportFlow);
  if (!canEdit && !canExport) {
    return null;
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('Actions')}
            className="opacity-60 group-hover:opacity-100 data-[state=open]:opacity-100"
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canEdit && (
            <DropdownMenuItem onSelect={onRename}>
              <Pencil className="size-4" />
              {t('Rename')}
            </DropdownMenuItem>
          )}
          {canEdit &&
            entry.kind === 'flow' &&
            !embedState.hideDuplicateFlow && (
              <DropdownMenuItem
                onSelect={() => actions.duplicate.mutate(entry.item.flow)}
                disabled={actions.duplicate.isPending}
              >
                <Copy className="size-4" />
                {t('Duplicate')}
              </DropdownMenuItem>
            )}
          {canEdit && !embedState.hideFolders && (
            <DropdownMenuItem onSelect={onMove}>
              <CornerUpLeft className="size-4" />
              {t('Move To')}
            </DropdownMenuItem>
          )}
          {canExport && (
            <DropdownMenuItem onSelect={() => actions.exportEntries([entry])}>
              <Download className="size-4" />
              {t('Export')}
            </DropdownMenuItem>
          )}
          {canEdit && entry.kind === 'flow' && !embedState.isEmbedded && (
            <ShareTemplateDialog
              flowId={entry.item.flow.id}
              flowVersionId={entry.item.flow.version.id}
            >
              <DropdownMenuItem onSelect={(event) => event.preventDefault()}>
                <Share2 className="size-4" />
                {t('Share')}
              </DropdownMenuItem>
            </ShareTemplateDialog>
          )}
          {canEdit && (
            <>
              <DropdownMenuSeparator />
              <ConfirmationDeleteDialog
                title={t('Delete {name}', { name })}
                message={t('Deleting "{name}" cannot be undone.', { name })}
                mutationFn={async () => {
                  await actions.remove.mutateAsync([entry]);
                }}
                onError={(error) =>
                  toast.error(
                    api.extractServerErrorMessage(
                      error,
                      t('Failed to delete item'),
                    ),
                  )
                }
                entityName={entry.kind}
                buttonText={t('Delete')}
              >
                <DropdownMenuItem
                  onSelect={(event) => event.preventDefault()}
                  className="text-danger-11 focus:text-danger-11"
                >
                  <Trash2 className="size-4" />
                  {t('Delete')}
                </DropdownMenuItem>
              </ConfirmationDeleteDialog>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function EntryDetails({ entry }: { entry: AllItemsEntry }) {
  if (entry.kind === 'flow') {
    return (
      <PieceIconList
        trigger={entry.item.flow.version.trigger}
        maxNumberOfIconsToShow={3}
        size="xs"
        skipProjectFilter
      />
    );
  }
  return <span className="text-xs text-gray-11">{t('Table')}</span>;
}

function EntryStatus({ entry }: { entry: AllItemsEntry }) {
  const syncFlowStatus = allItemsHooks.useSyncFlowStatus();
  if (entry.kind === 'flow') {
    return (
      <FlowStatusToggle
        flow={entry.item.flow}
        onStatusChanged={syncFlowStatus}
      />
    );
  }
  return <span className="text-xs text-gray-10">—</span>;
}

function ItemIcon({ entry }: { entry: AllItemsEntry }) {
  const { pieces } = piecesHooks.usePieces({ skipProjectFilter: true });
  if (entry.kind === 'table') {
    return (
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-lg"
        style={{
          backgroundColor: projectLook.color(entry.item.project),
          color: projectLook.onColor(entry.item.project),
        }}
      >
        <Table2 className="size-4" />
      </span>
    );
  }
  const trigger = entry.item.flow.version.trigger;
  const logo = flowStepUtils.isPieceStep(trigger)
    ? pieces?.find((piece) => piece.name === trigger.settings.pieceName)
        ?.logoUrl
    : undefined;
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-gray-6 bg-gray-1">
      {logo ? (
        <LogoPlate
          src={logo}
          alt=""
          className="size-6 rounded-md"
          innerClassName="p-0.5"
        />
      ) : (
        <Workflow className="size-4 text-gray-11" />
      )}
    </span>
  );
}

const ROW =
  'grid grid-cols-[20px_22px_minmax(0,1fr)_140px_170px_150px_84px_40px] items-center gap-3 px-4';
const TABLE_MIN_WIDTH = 'min-w-[960px]';

const SKELETON_NAME_WIDTHS = [
  'w-44',
  'w-32',
  'w-52',
  'w-36',
  'w-48',
  'w-28',
  'w-40',
  'w-56',
];

type AllItemsKind = AllItemsEntry['kind'];
