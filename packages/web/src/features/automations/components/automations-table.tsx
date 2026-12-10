import { FolderDto, isNil } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CircleCheck,
  CircleDashed,
  CircleX,
  Star,
} from 'lucide-react';
import { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { FormattedDate } from '@/components/custom/formatted-date';
import { StatusBadge } from '@/components/custom/status-badge';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AgentToolStack } from '@/features/agents/agent-tool-stack';
import { FlowStatusToggle } from '@/features/flows/components/flow-status-toggle';
import { PieceIconList } from '@/features/pieces/components/piece-icon-list';
import { authenticationSession } from '@/lib/authentication-session';
import { HandlerFlowStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { AutomationsKind, AutomationsSort, ListItem } from '../lib/types';
import { automationsUtils } from '../lib/utils';

export function automationsItemHref(item: ListItem): string {
  switch (item.type) {
    case 'flow':
      return authenticationSession.appendProjectRoutePrefix(
        `/flows/${item.id}`,
      );
    case 'table':
      return authenticationSession.appendProjectRoutePrefix(
        `/tables/${item.id}`,
      );
    case 'agent':
      return authenticationSession.appendProjectRoutePrefix(
        `/agents/${item.id}`,
      );
  }
}

export const AutomationsTable = ({
  kind,
  items,
  isLoading,
  folders,
  columns,
  owners,
  headerState,
  isSelected,
  onToggleItem,
  onToggleAll,
  isPinned,
  onTogglePin,
  failedCounts,
  failedSince,
  sort,
  onSortChange,
  onOpen,
  renderActions,
}: AutomationsTableProps) => {
  const folderNames = new Map(folders.map((f) => [f.id, f.displayName]));
  const SortIcon = SORT_ICONS[sort];
  const colCount =
    3 +
    (columns.folder ? 1 : 0) +
    (kind === 'flow' && columns.owner ? 1 : 0) +
    (kind === 'table' ? 0 : 1);

  const folderLabel = (item: ListItem) =>
    item.folderId
      ? folderNames.get(item.folderId) ?? t('No folder')
      : t('No folder');

  return (
    <>
      <Table
        containerClassName="hidden md:block"
        className="table-fixed"
        data-testid="automations-table"
      >
        <TableHeader className="border-t-0 bg-transparent [&_tr]:border-gray-6">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10 pl-4">
              <Checkbox
                aria-label={t('Select all')}
                checked={headerState}
                onCheckedChange={onToggleAll}
              />
            </TableHead>
            <TableHead className={HEAD}>
              <button
                type="button"
                onClick={() => onSortChange(automationsUtils.nextSort(sort))}
                aria-label={sortActionLabel(sort)}
                className="inline-flex items-center gap-1 rounded-sm hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
              >
                {t('Name')}
                <SortIcon className="size-3.5" />
              </button>
            </TableHead>
            {columns.folder && (
              <TableHead className={cn(HEAD, 'w-32')}>{t('Folder')}</TableHead>
            )}
            {kind === 'flow' && columns.owner && (
              <TableHead className={cn(HEAD, 'w-36')}>{t('Owner')}</TableHead>
            )}
            <TableHead className={cn(HEAD, 'w-28 text-right')}>
              {t('Updated')}
            </TableHead>
            {kind === 'flow' && (
              <TableHead className={cn(HEAD, 'w-48')}>{t('On')}</TableHead>
            )}
            {kind === 'agent' && (
              <TableHead className={cn(HEAD, 'w-32')}>{t('Status')}</TableHead>
            )}
            <TableHead
              className="w-12 pr-4 last:pr-4"
              aria-label={t('Actions')}
            />
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading
            ? Array.from({ length: SKELETON_ROWS }).map((_, index) => (
                <TableRow key={index} className="h-11 hover:bg-transparent">
                  <TableCell colSpan={colCount + 1} className="px-4">
                    <Skeleton className="h-4 w-1/3" />
                  </TableCell>
                </TableRow>
              ))
            : items.map((item) => {
                const selected = isSelected(item);
                return (
                  <TableRow
                    key={item.id}
                    data-state={selected ? 'selected' : undefined}
                    data-testid="automations-row"
                    className="relative h-11 border-gray-6 hover:bg-gray-2 data-[state=selected]:bg-accent-3"
                  >
                    <TableCell className="w-10 pl-4">
                      <Checkbox
                        className="relative z-10"
                        aria-label={t('Select {name}', { name: item.name })}
                        checked={selected}
                        onCheckedChange={() => onToggleItem(item)}
                      />
                    </TableCell>
                    <TableCell className="px-2">
                      <NameCell
                        item={item}
                        pinned={isPinned(item.id)}
                        onTogglePin={() => onTogglePin(item.id)}
                        onOpen={onOpen}
                      />
                    </TableCell>
                    {columns.folder && (
                      <TableCell className="px-2 text-gray-11">
                        <TruncatedText text={folderLabel(item)} />
                      </TableCell>
                    )}
                    {item.type === 'flow' && columns.owner && (
                      <TableCell className="px-2">
                        <Owner owner={owners.get(item.data.ownerId ?? '')} />
                      </TableCell>
                    )}
                    <TableCell className="px-2 text-right text-gray-11 tabular-nums">
                      <FormattedDate
                        date={new Date(item.updated)}
                        className="relative z-10"
                      />
                    </TableCell>
                    {item.type === 'flow' && (
                      <TableCell className="px-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <FlowOnCell item={item} />
                          <FailedBadge
                            flowId={item.id}
                            published={!isNil(item.data.publishedVersionId)}
                            count={failedCounts.get(item.id)}
                            since={failedSince}
                          />
                        </div>
                      </TableCell>
                    )}
                    {item.type === 'agent' && (
                      <TableCell className="px-2">
                        <AgentStatus item={item} />
                      </TableCell>
                    )}
                    <TableCell className="w-12 pr-4 text-right last:pr-4">
                      {renderActions(item)}
                    </TableCell>
                  </TableRow>
                );
              })}
        </TableBody>
      </Table>

      <ul className="flex flex-col md:hidden" data-testid="automations-cards">
        {isLoading
          ? Array.from({ length: SKELETON_ROWS }).map((_, index) => (
              <li key={index} className="border-b border-gray-6 px-4 py-3">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-1/3" />
              </li>
            ))
          : items.map((item) => {
              const selected = isSelected(item);
              return (
                <li
                  key={item.id}
                  data-state={selected ? 'selected' : undefined}
                  className="relative flex items-start gap-3 border-b border-gray-6 px-4 py-3 data-[state=selected]:bg-accent-3"
                >
                  <Checkbox
                    className="relative z-10 mt-0.5"
                    aria-label={t('Select {name}', { name: item.name })}
                    checked={selected}
                    onCheckedChange={() => onToggleItem(item)}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <NameCell
                      item={item}
                      pinned={isPinned(item.id)}
                      onTogglePin={() => onTogglePin(item.id)}
                      onOpen={onOpen}
                      compact
                    />
                    <div className="flex min-w-0 items-center gap-2 text-xs text-gray-11">
                      {columns.folder && (
                        <>
                          <span className="min-w-0 truncate">
                            {folderLabel(item)}
                          </span>
                          <span aria-hidden>·</span>
                        </>
                      )}
                      <FormattedDate
                        date={new Date(item.updated)}
                        className="shrink-0 tabular-nums"
                      />
                    </div>
                    {item.type === 'agent' && <AgentStatus item={item} />}
                    {item.type === 'flow' && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <FlowOnCell item={item} />
                        <FailedBadge
                          flowId={item.id}
                          published={!isNil(item.data.publishedVersionId)}
                          count={failedCounts.get(item.id)}
                          since={failedSince}
                        />
                      </div>
                    )}
                  </div>
                  {renderActions(item)}
                </li>
              );
            })}
      </ul>
    </>
  );
};

function NameCell({
  item,
  pinned,
  onTogglePin,
  onOpen,
  compact = false,
}: {
  item: ListItem;
  pinned: boolean;
  onTogglePin: () => void;
  onOpen: (item: ListItem, event: React.MouseEvent) => void;
  compact?: boolean;
}) {
  const href = automationsItemHref(item);
  const location = useLocation();
  const name = item.name.trim() || t('Untitled');
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onTogglePin}
            aria-pressed={pinned}
            aria-label={
              pinned ? t('Remove from favorites') : t('Add to favorites')
            }
            className="relative z-10 flex size-6 shrink-0 items-center justify-center rounded-sm text-gray-11 hover:bg-gray-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
          >
            <Star
              className={cn(
                'size-4',
                pinned && 'fill-swatch-6-mark text-swatch-6-mark',
              )}
            />
          </button>
        </TooltipTrigger>
        <TooltipContent>
          {pinned ? t('Remove from favorites') : t('Add to favorites')}
        </TooltipContent>
      </Tooltip>
      <TextWithTooltip tooltipMessage={name}>
        <Link
          to={href}
          state={
            item.type === 'agent'
              ? { backTo: `${location.pathname}${location.search}` }
              : undefined
          }
          onClick={(event) => onOpen(item, event)}
          data-testid="automations-row-name"
          className={cn(
            'min-w-0 truncate font-medium text-gray-12 outline-none after:absolute after:inset-0 focus-visible:underline',
            compact ? 'flex-1' : 'shrink',
          )}
        >
          {name}
        </Link>
      </TextWithTooltip>
      {item.type === 'flow' && !compact && (
        <PieceIconList
          trigger={item.data.version.trigger}
          maxNumberOfIconsToShow={2}
          size="xs"
          className="relative z-10 flex shrink-0 gap-0.5"
        />
      )}
      {item.type === 'agent' && !compact && item.data.toolCount > 0 && (
        <div className="relative z-10 shrink-0">
          <AgentToolStack
            toolCount={item.data.toolCount}
            toolPieceNames={item.data.toolPieceNames}
            toolTypes={item.data.toolTypes}
          />
        </div>
      )}
    </div>
  );
}

function FailedBadge({
  flowId,
  published,
  count,
  since,
}: {
  flowId: string;
  published: boolean;
  count: number | undefined;
  since: string;
}) {
  if (isNil(count) || count === 0 || !published) {
    return null;
  }
  const params = new URLSearchParams({
    flowId,
    status: 'FAILED',
    createdAfter: since,
  });
  return (
    <Link
      to={authenticationSession.appendProjectRoutePrefix(`/runs?${params}`)}
      className="relative z-10 inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-danger-3 px-2 text-xs font-medium whitespace-nowrap text-danger-11 hover:bg-danger-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-9"
      aria-label={t(
        '{count, plural, =1 {1 failed run today. View runs} other {# failed runs today. View runs}}',
        { count },
      )}
    >
      <CircleX className="size-3.5" />
      {t('Failed · {count} today', { count })}
    </Link>
  );
}

function FlowOnCell({ item }: { item: ListItem }) {
  if (item.type !== 'flow') return null;
  if (isNil(item.data.publishedVersionId)) {
    return (
      <span className="min-w-0 truncate text-gray-11">
        {t('Not published')}
      </span>
    );
  }
  return (
    <div className="relative z-10 shrink-0">
      <FlowStatusToggle flow={item.data} />
    </div>
  );
}

function AgentStatus({ item }: { item: ListItem }) {
  if (item.type !== 'agent') return null;
  return item.data.isPublished ? (
    <StatusBadge
      status={HandlerFlowStatus.PUBLISHED}
      icon={CircleCheck}
      text={t('Published')}
    />
  ) : (
    <StatusBadge
      status={HandlerFlowStatus.DRAFT}
      icon={CircleDashed}
      text={t('Draft')}
    />
  );
}

function Owner({ owner }: { owner: OwnerInfo | undefined }) {
  if (!owner) {
    return <span className="text-gray-11">—</span>;
  }
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="shrink-0">{owner.icon}</span>
      <TruncatedText text={owner.label} />
    </div>
  );
}

function TruncatedText({ text }: { text: string }) {
  return (
    <TextWithTooltip tooltipMessage={text}>
      <span className="relative z-10 block min-w-0 truncate">{text}</span>
    </TextWithTooltip>
  );
}

function sortActionLabel(sort: AutomationsSort): string {
  switch (sort) {
    case 'default':
      return t('Sort by name A to Z');
    case 'name-asc':
      return t('Sort by name Z to A');
    case 'name-desc':
      return t('Clear name sorting');
  }
}

const HEAD = 'px-2 text-xs font-medium text-gray-11';
const SKELETON_ROWS = 8;
const SORT_ICONS = {
  default: ArrowUpDown,
  'name-asc': ArrowUp,
  'name-desc': ArrowDown,
} satisfies Record<AutomationsSort, unknown>;

type OwnerInfo = { label: string; icon?: ReactNode };

type AutomationsTableProps = {
  kind: AutomationsKind;
  items: ListItem[];
  isLoading: boolean;
  folders: FolderDto[];
  columns: { folder: boolean; owner: boolean };
  owners: Map<string, OwnerInfo>;
  headerState: boolean | 'indeterminate';
  isSelected: (item: ListItem) => boolean;
  onToggleItem: (item: ListItem) => void;
  onToggleAll: () => void;
  isPinned: (id: string) => boolean;
  onTogglePin: (id: string) => void;
  failedCounts: Map<string, number>;
  failedSince: string;
  sort: AutomationsSort;
  onSortChange: (sort: AutomationsSort) => void;
  onOpen: (item: ListItem, event: React.MouseEvent) => void;
  renderActions: (item: ListItem) => ReactNode;
};
