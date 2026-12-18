import { t } from 'i18next';
import { Table2, Workflow } from 'lucide-react';

import { ApAvatar } from '@/components/custom/ap-avatar';
import { LogoPlate } from '@/components/custom/logo-plate';
import { Skeleton } from '@/components/ui/skeleton';
import { FlowStatusToggle } from '@/features/flows';
import { PieceIconList, piecesHooks } from '@/features/pieces';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { allItemsHooks } from '../hooks/use-all-items';
import { AllItemsEntry, allItemsEntries } from '../lib/all-items-entries';
import { flowStepUtils } from '../lib/flow-steps';
import { projectLook } from '../lib/project-look';

export function AllItemsTable({
  entries,
  onOpen,
}: {
  entries: AllItemsEntry[];
  onOpen: (entry: AllItemsEntry) => void;
}) {
  return (
    <div
      data-testid="all-items-table"
      className="overflow-x-auto rounded-xl border border-gray-6"
    >
      <div className={TABLE_MIN_WIDTH}>
        <HeaderRow />
        {entries.map((entry) => (
          <AllItemsRow
            key={allItemsEntries.key(entry)}
            entry={entry}
            onOpen={() => onOpen(entry)}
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
        <HeaderRow />
        {SKELETON_NAME_WIDTHS.map((nameWidth, index) => (
          <SkeletonRow key={index} kind={kind} nameWidth={nameWidth} />
        ))}
      </div>
    </div>
  );
}

function HeaderRow() {
  return (
    <div
      className={cn(
        ROW,
        'h-10 border-b border-gray-6 bg-gray-2 text-xs font-medium text-gray-11',
      )}
    >
      <span>{t('Name')}</span>
      <span>{t('Details')}</span>
      <span>{t('Owner')}</span>
      <span>{t('Status')}</span>
      <span className="text-right">{t('Updated')}</span>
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
    </div>
  );
}

function AllItemsRow({
  entry,
  onOpen,
}: {
  entry: AllItemsEntry;
  onOpen: () => void;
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
      )}
    >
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
    </div>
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
  'grid grid-cols-[minmax(0,1fr)_140px_170px_150px_84px] items-center gap-3 px-4';
const TABLE_MIN_WIDTH = 'min-w-[840px]';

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
