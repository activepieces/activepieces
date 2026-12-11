import {
  FlowRunStatus,
  FlowStatus,
  FolderDto,
  isNil,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bot,
  CircleCheck,
  CircleDashed,
  CircleX,
  Sparkles,
  Star,
  Workflow,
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
import { FlowCreatedByBadge } from '@/features/flows/components/flow-created-by-badge';
import { FlowStatusToggle } from '@/features/flows/components/flow-status-toggle';
import { PieceIconList } from '@/features/pieces/components/piece-icon-list';
import { authenticationSession } from '@/lib/authentication-session';
import { HandlerFlowStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { AutomationsPageKind, AutomationsSort, ListItem } from '../lib/types';
import { automationsUtils } from '../lib/utils';

export function automationsItemHref(item: ListItem): string {
  return `/projects/${item.data.projectId}/${ITEM_PATHS[item.type]}/${item.id}`;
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
  failedRange,
  sort,
  onSortChange,
  onOpen,
  renderActions,
  emptyState,
  spaceName,
  isForeign,
  showAssistantMark,
}: AutomationsTableProps) => {
  const folderNames = new Map(folders.map((f) => [f.id, f.displayName]));
  const SortIcon = SORT_ICONS[sort];
  const isTables = kind === 'table';
  const colCount =
    3 +
    (columns.folder ? 1 : 0) +
    (columns.space ? 1 : 0) +
    (!isTables && columns.owner ? 1 : 0) +
    (isTables ? 0 : 1);

  const folderLabel = (item: ListItem) =>
    item.folderId
      ? folderNames.get(item.folderId) ?? t('No folder')
      : t('No folder');

  return (
    <>
      <Table
        containerClassName="hidden md:block"
        data-testid="automations-table"
      >
        <TableHeader className="border-t-0 bg-transparent [&_tr]:border-gray-6">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10 min-w-10 pl-4">
              <Checkbox
                aria-label={t('Select all')}
                checked={headerState}
                onCheckedChange={onToggleAll}
              />
            </TableHead>
            <TableHead
              className={cn(HEAD, 'w-full')}
              aria-sort={ARIA_SORT[sort]}
            >
              <button
                type="button"
                onClick={() => onSortChange(automationsUtils.nextSort(sort))}
                title={sortActionLabel(sort)}
                className="inline-flex items-center gap-1 rounded-sm hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
              >
                {t('Name')}
                <SortIcon className="size-3.5" />
              </button>
            </TableHead>
            {columns.space && (
              <TableHead className={FIT_HEAD}>{t('Space')}</TableHead>
            )}
            {columns.folder && (
              <TableHead className={cn(FIT_HEAD, '@max-4xl/page:hidden')}>
                {t('Folder')}
              </TableHead>
            )}
            {!isTables && columns.owner && (
              <TableHead className={cn(FIT_HEAD, '@max-5xl/page:hidden')}>
                {t('Owner')}
              </TableHead>
            )}
            <TableHead
              className={cn(FIT_HEAD, 'text-right @max-3xl/page:hidden')}
            >
              {t('Updated')}
            </TableHead>
            {!isTables && (
              <TableHead className={FIT_HEAD}>
                {columns.type ? t('Status') : t('On')}
              </TableHead>
            )}
            <TableHead
              className="w-12 min-w-12 pr-4 last:pr-4"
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
                      <RowCheckbox
                        item={item}
                        selected={selected}
                        foreign={isForeign(item)}
                        onToggle={() => onToggleItem(item)}
                      />
                    </TableCell>
                    <TableCell className="w-full max-w-0 px-2 py-1.5">
                      <NameCell
                        item={item}
                        pinned={isPinned(item.id)}
                        onTogglePin={() => onTogglePin(item.id)}
                        onOpen={onOpen}
                        showType={columns.type}
                        showAssistantMark={showAssistantMark}
                        failedBadge={
                          item.type === 'flow' && (
                            <FailedBadge
                              flowId={item.id}
                              count={failedCounts.get(item.id)}
                              range={failedRange}
                            />
                          )
                        }
                      />
                    </TableCell>
                    {columns.space && (
                      <TableCell className="px-2 text-gray-11">
                        <TruncatedText
                          text={spaceName(item)}
                          className="max-w-32"
                        />
                      </TableCell>
                    )}
                    {columns.folder && (
                      <TableCell className="px-2 text-gray-11 @max-4xl/page:hidden">
                        <TruncatedText
                          text={folderLabel(item)}
                          className="max-w-32"
                        />
                      </TableCell>
                    )}
                    {item.type !== 'table' && columns.owner && (
                      <TableCell className="px-2 @max-5xl/page:hidden">
                        <Owner owner={owners.get(item.data.ownerId ?? '')} />
                      </TableCell>
                    )}
                    <TableCell className="px-2 text-right whitespace-nowrap text-gray-11 tabular-nums @max-3xl/page:hidden">
                      <FormattedDate
                        date={new Date(item.updated)}
                        className="relative z-10"
                      />
                    </TableCell>
                    {item.type === 'flow' && (
                      <TableCell className="px-2 whitespace-nowrap">
                        <FlowOnCell item={item} readOnly={isForeign(item)} />
                      </TableCell>
                    )}
                    {item.type === 'agent' && (
                      <TableCell className="px-2 whitespace-nowrap">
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

      {!isLoading && items.length === 0 && emptyState}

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
                  <RowCheckbox
                    item={item}
                    selected={selected}
                    foreign={isForeign(item)}
                    onToggle={() => onToggleItem(item)}
                    className="mt-0.5"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <NameCell
                      item={item}
                      pinned={isPinned(item.id)}
                      onTogglePin={() => onTogglePin(item.id)}
                      onOpen={onOpen}
                      showType={columns.type}
                      showAssistantMark={showAssistantMark}
                      compact
                    />
                    <div className="flex min-w-0 items-center gap-2 text-xs text-gray-11">
                      {columns.space && (
                        <>
                          <span className="min-w-0 truncate">
                            {spaceName(item)}
                          </span>
                          <span aria-hidden>·</span>
                        </>
                      )}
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
                        <FlowOnCell item={item} readOnly={isForeign(item)} />
                        <FailedBadge
                          flowId={item.id}
                          count={failedCounts.get(item.id)}
                          range={failedRange}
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

export function NameCell({
  item,
  pinned,
  onTogglePin,
  onOpen,
  failedBadge,
  showType = false,
  showAssistantMark = false,
  compact = false,
}: {
  item: ListItem;
  pinned: boolean;
  onTogglePin: () => void;
  onOpen: (item: ListItem, event: React.MouseEvent) => void;
  failedBadge?: ReactNode;
  showType?: boolean;
  showAssistantMark?: boolean;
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
      {showType && <TypeIcon item={item} />}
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
            'min-w-0 font-medium text-gray-12 outline-none after:absolute after:inset-0 focus-visible:underline',
            compact ? 'line-clamp-2 flex-1 break-words' : 'shrink truncate',
          )}
        >
          {name}
        </Link>
      </TextWithTooltip>
      {item.type === 'flow' && !compact && (
        <PieceIconList
          trigger={item.data.version.trigger}
          maxNumberOfIconsToShow={1}
          size="xs"
          className="relative z-10 flex shrink-0 gap-0.5"
        />
      )}
      {showAssistantMark && automationsUtils.isMadeByAssistant(item) ? (
        <MadeByAssistantBadge />
      ) : (
        item.type === 'flow' && (
          <span className="relative z-10 shrink-0">
            <FlowCreatedByBadge createdBy={item.data.createdBy} />
          </span>
        )
      )}
      {failedBadge}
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

function RowCheckbox({
  item,
  selected,
  foreign,
  onToggle,
  className,
}: {
  item: ListItem;
  selected: boolean;
  foreign: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const checkbox = (
    <Checkbox
      className={cn('relative z-10', className)}
      aria-label={t('Select {name}', { name: item.name })}
      checked={selected}
      disabled={foreign}
      onCheckedChange={onToggle}
    />
  );
  if (!foreign) return checkbox;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn('relative z-10 inline-flex', className)}>
          {checkbox}
        </span>
      </TooltipTrigger>
      <TooltipContent>{t('Open its space to change it')}</TooltipContent>
    </Tooltip>
  );
}

function TypeIcon({ item }: { item: ListItem }) {
  const isAgent = item.type === 'agent';
  const Icon = isAgent ? Bot : Workflow;
  const label = isAgent ? t('Agent') : t('Flow');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={label}
          className="relative z-10 flex size-4 shrink-0 items-center justify-center text-gray-11"
        >
          <Icon className="size-4" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function MadeByAssistantBadge() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={t('Made by Assistant')}
          className="relative z-10 inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-gray-3 text-gray-11"
        >
          <Sparkles className="size-3.5" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{t('Made by Assistant')}</TooltipContent>
    </Tooltip>
  );
}

function FailedBadge({
  flowId,
  count,
  range,
}: {
  flowId: string;
  count: number | undefined;
  range: FailedRange;
}) {
  if (isNil(count) || count === 0) {
    return null;
  }
  const params = new URLSearchParams([
    ['flowId', flowId],
    ['status', FlowRunStatus.FAILED],
    ['createdAfter', range.since],
    ['createdBefore', range.until],
  ]);
  return (
    <Link
      to={authenticationSession.appendProjectRoutePrefix(`/runs?${params}`)}
      className="relative z-10 inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-danger-3 px-2 text-xs font-medium whitespace-nowrap text-danger-11 hover:bg-danger-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-9"
    >
      <CircleX className="size-3.5" aria-hidden />
      <span className="@max-3xl/page:hidden">
        {t('Failed · {count} today', { count })}
      </span>
      <span className="hidden @max-3xl/page:inline" aria-hidden>
        {count}
      </span>
      <span className="sr-only @3xl/page:hidden">
        {t('Failed · {count} today', { count })}
      </span>
      <span className="sr-only">{t('View runs')}</span>
    </Link>
  );
}

export function FlowOnCell({
  item,
  readOnly = false,
}: {
  item: ListItem;
  readOnly?: boolean;
}) {
  if (item.type !== 'flow') return null;
  if (isNil(item.data.publishedVersionId)) {
    return (
      <span className="min-w-0 truncate text-gray-11">
        {t('Not published')}
      </span>
    );
  }
  if (readOnly) {
    return (
      <span className="text-gray-11">
        {item.data.status === FlowStatus.ENABLED ? t('On') : t('Off')}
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
      <TruncatedText text={owner.label} className="max-w-32" />
    </div>
  );
}

function TruncatedText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <TextWithTooltip tooltipMessage={text}>
      <span
        className={cn(
          'relative z-10 block min-w-0 truncate whitespace-nowrap',
          className,
        )}
      >
        {text}
      </span>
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

const ITEM_PATHS = {
  flow: 'flows',
  table: 'tables',
  agent: 'agents',
} as const satisfies Record<ListItem['type'], string>;
const HEAD = 'px-2 text-xs font-medium text-gray-11';
const FIT_HEAD = cn(HEAD, 'w-px whitespace-nowrap');
const ARIA_SORT = {
  default: 'none',
  'name-asc': 'ascending',
  'name-desc': 'descending',
} as const satisfies Record<AutomationsSort, string>;
const SKELETON_ROWS = 8;
const SORT_ICONS = {
  default: ArrowUpDown,
  'name-asc': ArrowUp,
  'name-desc': ArrowDown,
} satisfies Record<AutomationsSort, unknown>;

type OwnerInfo = { label: string; icon?: ReactNode };
type FailedRange = { since: string; until: string };

type AutomationsTableProps = {
  kind: AutomationsPageKind;
  items: ListItem[];
  isLoading: boolean;
  folders: FolderDto[];
  columns: { folder: boolean; owner: boolean; type: boolean; space: boolean };
  owners: Map<string, OwnerInfo>;
  headerState: boolean | 'indeterminate';
  isSelected: (item: ListItem) => boolean;
  onToggleItem: (item: ListItem) => void;
  onToggleAll: () => void;
  isPinned: (id: string) => boolean;
  onTogglePin: (id: string) => void;
  failedCounts: Map<string, number>;
  failedRange: FailedRange;
  sort: AutomationsSort;
  onSortChange: (sort: AutomationsSort) => void;
  onOpen: (item: ListItem, event: React.MouseEvent) => void;
  renderActions: (item: ListItem) => ReactNode;
  emptyState?: ReactNode;
  spaceName: (item: ListItem) => string;
  isForeign: (item: ListItem) => boolean;
  showAssistantMark: boolean;
};
