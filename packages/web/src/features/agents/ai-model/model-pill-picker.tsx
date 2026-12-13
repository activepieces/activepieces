import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import {
  Check,
  ChevronDown,
  LucideIcon,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  memo,
  ReactNode,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';

import { LogoPlate } from '@/components/custom/logo-plate';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

export function ModelPillPicker<T>({
  groups,
  current,
  isError,
  onRetry,
  onPick,
  disabled,
}: ModelPillPickerProps<T>) {
  const [open, setOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closedByPickRef = useRef(false);
  const pickRow = useCallback(
    (row: PillRow<T>) => {
      if (!row.selected) {
        onPick(row.value);
      }
      closedByPickRef.current = true;
      contentRef.current?.setAttribute('inert', '');
      flushSync(() => setOpen(false));
      focusComposer({ trigger: triggerRef.current });
    },
    [onPick],
  );
  return (
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-label={
            isNil(current.icon)
              ? current.label
              : t('Model: {name}', { name: current.label })
          }
          data-testid="model-picker-trigger"
          className={cn(
            'flex h-8 max-w-[190px] min-w-0 shrink items-center gap-1.5 rounded-full pr-2.5 pl-2 text-left transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 data-[state=open]:bg-gray-3 disabled:pointer-events-none disabled:opacity-50 @chat-sm/chat:max-w-60',
            focusRing,
          )}
        >
          {current.warn ? (
            <TriangleAlert className="size-3.5 shrink-0 text-warning-11" />
          ) : (
            !isNil(current.icon) && (
              <PillIconView icon={current.icon} size="pill" />
            )
          )}
          <TextWithTooltip tooltipMessage={current.label}>
            <span className="truncate text-sm leading-4 text-gray-12">
              {current.label}
            </span>
          </TextWithTooltip>
          <ChevronDown className="size-3 shrink-0 text-gray-10" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        side="top"
        align="start"
        sideOffset={8}
        collisionPadding={8}
        collisionBoundary={
          findChatContainer({ trigger: triggerRef.current }) ?? undefined
        }
        className="w-[min(360px,var(--radix-popover-content-available-width))] overflow-hidden rounded-2xl border-gray-6 p-0 shadow-[0_12px_32px_rgb(0_0_0/0.08),0_2px_6px_rgb(0_0_0/0.04)] data-[side=top]:slide-in-from-bottom-0 data-[state=closed]:duration-[160ms] data-[state=open]:duration-[180ms] data-[state=open]:[--tw-enter-scale:.96] data-[state=closed]:[--tw-exit-scale:.96] motion-reduce:data-[state=open]:[--tw-enter-scale:1] motion-reduce:data-[state=closed]:[--tw-exit-scale:1]"
        onOpenAutoFocus={(event) => {
          const list =
            contentRef.current?.querySelector<HTMLElement>('[cmdk-list]');
          if (!isNil(list) && countRows({ groups }) <= SEARCH_THRESHOLD) {
            event.preventDefault();
            list.focus();
          }
        }}
        onCloseAutoFocus={(event) => {
          if (closedByPickRef.current) {
            event.preventDefault();
            closedByPickRef.current = false;
            focusComposer({ trigger: triggerRef.current });
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Tab') {
            setOpen(false);
          }
        }}
      >
        {isError ? (
          <PanelMessage title={t("Couldn't load models")}>
            <button
              type="button"
              onClick={onRetry}
              className={cn(
                'h-7 rounded-lg border border-gray-6 bg-panel px-2.5 text-sm leading-4 text-gray-12 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-2',
                focusRing,
              )}
            >
              {t('Try again')}
            </button>
          </PanelMessage>
        ) : groups.length === 0 ? (
          <PanelMessage title={t('No models yet')}>
            <span className="flex h-7 items-center text-sm leading-5 text-gray-11">
              {t('Ask your admin to add an AI provider.')}
            </span>
          </PanelMessage>
        ) : (
          <PillPanel groups={groups} onPick={pickRow} />
        )}
      </PopoverContent>
    </Popover>
  );
}

function PillPanel<T>({
  groups,
  onPick,
}: {
  groups: PillGroup<T>[];
  onPick: (row: PillRow<T>) => void;
}) {
  const reduced = useReducedMotion();
  const rows = useMemo(() => groups.flatMap((group) => group.rows), [groups]);
  const searchable = rows.length > SEARCH_THRESHOLD;
  const [search, setSearch] = useState('');
  const [highlighted, setHighlighted] = useState(
    (rows.find((row) => row.selected) ?? rows[0])?.id ?? '',
  );
  const slideRef = useRef(false);
  const [expanded, setExpanded] = useState<string[]>([]);

  const needle = search.trim().toLowerCase();
  const visibleGroups = useMemo(
    () =>
      groups
        .map((group) =>
          capGroup({
            group: {
              ...group,
              rows: group.rows.filter((row) => matchesSearch({ row, needle })),
            },
            expanded: expanded.includes(group.id),
          }),
        )
        .filter((group) => group.rows.length > 0),
    [groups, needle, expanded],
  );
  const sizerRows = useMemo(
    () =>
      groups.flatMap(
        (group) =>
          capGroup({ group, expanded: expanded.includes(group.id) }).rows,
      ),
    [groups, expanded],
  );
  const noMatch = visibleGroups.length === 0;
  const showHeadings = visibleGroups.length > 1;
  const activeRow = rows.find((row) => row.id === highlighted);
  const activeShowAll = visibleGroups.find(
    (group) => showAllId(group.id) === highlighted,
  );
  const active =
    activeRow ??
    (isNil(activeShowAll)
      ? undefined
      : {
          id: highlighted,
          footer: {
            title: t(
              '{count, plural, =1 {1 more model} other {# more models}}',
              {
                count: activeShowAll.hiddenCount,
              },
            ),
            facts: t('Currently showing the first {count}', {
              count: GROUP_CAP,
            }),
            capabilities: '',
          },
        });
  const sizers = useMemo(
    () =>
      sizerRows.map((row) => (
        <div
          key={row.id}
          aria-hidden
          className="invisible flex min-w-0 flex-col gap-1 [grid-area:1/1]"
        >
          <span className="line-clamp-2 text-sm leading-5 wrap-break-word">
            {row.footer.title}
          </span>
          {row.footer.facts !== '' && (
            <span className="truncate text-xs leading-4.5">
              {row.footer.facts}
            </span>
          )}
          {row.footer.capabilities !== '' && (
            <span className="truncate text-xs leading-4.5">
              {row.footer.capabilities}
            </span>
          )}
        </div>
      )),
    [sizerRows],
  );

  const showAll = (group: CappedGroup<T>) => {
    setExpanded((current) => [...current, group.id]);
    setHighlighted(group.firstHiddenId ?? '');
  };

  const pickById = useCallback(
    (id: string) => {
      const row = rows.find((candidate) => candidate.id === id);
      if (!isNil(row)) onPick(row);
    },
    [rows, onPick],
  );

  const highlightRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = highlightRef.current;
    if (isNil(element)) return;
    const row = Array.from(
      element.parentElement?.querySelectorAll<HTMLElement>('[data-row-id]') ??
        [],
    ).find((candidate) => candidate.dataset.rowId === highlighted);
    if (isNil(row)) {
      element.style.opacity = '0';
      return;
    }
    element.style.transition =
      slideRef.current && !reduced
        ? `transform 150ms ${MOTION.easeOutCss}`
        : 'none';
    element.style.transform = `translateY(${row.offsetTop}px)`;
    element.style.opacity = '1';
    if (highlighted.endsWith(':show-all'))
      row.scrollIntoView({ block: 'nearest' });
  }, [highlighted, reduced, visibleGroups]);

  return (
    <Command
      shouldFilter={false}
      value={highlighted}
      tabIndex={-1}
      className="outline-hidden"
      onValueChange={(value) => {
        slideRef.current = true;
        setHighlighted(value);
      }}
    >
      {searchable && (
        <CommandInput
          autoFocus
          containerClassName="h-11 gap-2 border-gray-5 px-4"
          value={search}
          onValueChange={(value: string) => {
            slideRef.current = false;
            setSearch(value);
            const first = rows.find((row) =>
              matchesSearch({ row, needle: value.trim().toLowerCase() }),
            );
            setHighlighted(first?.id ?? '');
          }}
          placeholder={t('Search models')}
          className="h-full py-0 text-gray-12 placeholder:text-gray-9"
        />
      )}
      {noMatch ? (
        <div className="flex h-[292px] max-h-[max(96px,calc(var(--radix-popover-content-available-height)-164px))] flex-col items-center justify-center gap-2.5 px-5 text-center">
          <span className="text-sm leading-5 text-gray-12">
            {t('No models match "{query}"', { query: search.trim() })}
          </span>
          <span className="text-sm leading-5 text-gray-11">
            {t('Your admin picks which models show.')}
          </span>
        </div>
      ) : (
        <CommandList
          className={cn(
            'overflow-y-auto outline-hidden',
            searchable
              ? 'h-[292px] max-h-[max(96px,calc(var(--radix-popover-content-available-height)-164px))]'
              : 'max-h-[max(96px,calc(var(--radix-popover-content-available-height)-120px))]',
          )}
        >
          <div className="relative flex flex-col gap-0.5 p-1.5">
            <div
              ref={highlightRef}
              aria-hidden
              className="pointer-events-none absolute inset-x-1.5 top-0 h-9 rounded-[10px] bg-gray-3 opacity-0"
            />
            {visibleGroups.map((group, index) => (
              <div key={group.id} className="flex flex-col gap-0.5">
                {showHeadings && (
                  <div
                    className={cn(
                      'flex h-7 items-end px-2.5 pb-0.5 text-xs leading-4 font-medium text-gray-11',
                      index === 0 ? 'pt-1' : 'pt-2',
                    )}
                  >
                    <TextWithTooltip tooltipMessage={group.heading}>
                      <span className="truncate">{group.heading}</span>
                    </TextWithTooltip>
                  </div>
                )}
                {group.rows.map((row) => (
                  <PillRowItem key={row.id} row={row} onPick={pickById} />
                ))}
                {group.hiddenCount > 0 && (
                  <CommandItem
                    value={showAllId(group.id)}
                    data-row-id={showAllId(group.id)}
                    onSelect={() => showAll(group)}
                    className="h-9 gap-2.5 rounded-[10px] px-2.5 text-sm leading-5 text-gray-11 data-[selected=true]:bg-transparent data-[selected=true]:text-gray-12"
                  >
                    <span
                      aria-hidden
                      className="flex size-5.5 shrink-0 items-center justify-center rounded-md border border-gray-6 bg-panel"
                    >
                      <Plus className="size-3.5 text-gray-11" />
                    </span>
                    {t('Show all {count}', {
                      count: group.totalCount,
                    })}
                  </CommandItem>
                )}
              </div>
            ))}
          </div>
        </CommandList>
      )}
      <div
        aria-live="polite"
        aria-hidden={noMatch}
        className={cn(
          'grid grid-cols-[minmax(0,1fr)] overflow-hidden border-t border-gray-5 bg-gray-1 px-4 pt-3 pb-3.5',
          noMatch && 'invisible',
        )}
      >
        {sizers}
        {!isNil(active) && (
          <div
            key={active.id}
            data-active
            className="flex min-w-0 animate-in flex-col gap-1 fade-in-0 duration-(--dur-fast) ease-(--ease-ap-out) [grid-area:1/1] motion-reduce:animate-none"
          >
            <TextWithTooltip tooltipMessage={active.footer.title}>
              <span className="line-clamp-2 text-sm leading-5 wrap-break-word text-gray-12">
                {active.footer.title}
              </span>
            </TextWithTooltip>
            {active.footer.facts !== '' && (
              <TextWithTooltip tooltipMessage={active.footer.facts}>
                <span className="truncate text-xs leading-4.5 text-gray-11">
                  {active.footer.facts}
                </span>
              </TextWithTooltip>
            )}
            {active.footer.capabilities !== '' && (
              <span className="truncate text-xs leading-4.5 text-gray-11">
                {active.footer.capabilities}
              </span>
            )}
          </div>
        )}
      </div>
    </Command>
  );
}

const PillRowItem = memo(function PillRowItem({
  row,
  onPick,
}: {
  row: PillRowView;
  onPick: (id: string) => void;
}) {
  return (
    <CommandItem
      value={row.id}
      data-row-id={row.id}
      aria-current={row.selected ? 'true' : undefined}
      onSelect={() => onPick(row.id)}
      className="h-9 gap-2.5 rounded-[10px] px-2.5 data-[selected=true]:bg-transparent"
    >
      <PillIconView icon={row.icon} size="row" />
      <TextWithTooltip tooltipMessage={row.name}>
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-sm leading-5',
            row.selected && 'font-medium',
          )}
        >
          {row.name}
        </span>
      </TextWithTooltip>
      <span className="w-14 shrink-0 text-right text-xs leading-4 text-gray-11">
        {row.isDefault ? t('Default') : ''}
      </span>
      <Check
        aria-hidden
        className={cn(
          'size-4 shrink-0 text-accent-9',
          !row.selected && 'invisible',
        )}
      />
      {row.selected && <span className="sr-only">{t('Current')}</span>}
    </CommandItem>
  );
});

function PanelMessage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-[140px] flex-col items-center justify-center gap-2.5 px-5 text-center">
      <span className="text-sm leading-5 text-gray-12">{title}</span>
      {children}
    </div>
  );
}

function PillIconView({
  icon,
  size,
}: {
  icon: PillIcon;
  size: 'pill' | 'row';
}) {
  const isPill = size === 'pill';
  const box = isPill ? 'size-4.5 rounded-[5px]' : 'size-5.5 rounded-md';
  if (icon.kind === 'key') {
    return (
      <span
        className={cn(
          'flex shrink-0 items-center justify-center overflow-hidden border border-gray-6 bg-panel',
          box,
        )}
      >
        <LogoPlate src={icon.logoUrl} alt={icon.name} size="xxs" />
      </span>
    );
  }
  if (icon.kind === 'tier') {
    return (
      <span
        className={cn(
          'flex shrink-0 items-center justify-center bg-gray-3',
          'text-xs',
          box,
        )}
      >
        {icon.emoji}
      </span>
    );
  }
  const Icon = icon.icon;
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center bg-accent-2',
        box,
      )}
    >
      <Icon className={cn('text-accent-11', isPill ? 'size-3' : 'size-3.5')} />
    </span>
  );
}

function matchesSearch({
  row,
  needle,
}: {
  row: Pick<PillRowView, 'searchText'>;
  needle: string;
}): boolean {
  return row.searchText.toLowerCase().includes(needle);
}

function countRows<T>({ groups }: { groups: PillGroup<T>[] }): number {
  return groups.reduce((total, group) => total + group.rows.length, 0);
}

function findChatContainer({
  trigger,
}: {
  trigger: HTMLElement | null;
}): HTMLElement | null {
  return trigger?.closest<HTMLElement>('[class~="@container/chat"]') ?? null;
}

function focusComposer({ trigger }: { trigger: HTMLElement | null }) {
  const composer = findChatContainer({ trigger })?.querySelector<HTMLElement>(
    'textarea',
  );
  (composer ?? trigger)?.focus();
}

const SEARCH_THRESHOLD = 8;
const GROUP_CAP = 30;

function capGroup<T>({
  group,
  expanded,
}: {
  group: PillGroup<T>;
  expanded: boolean;
}): CappedGroup<T> {
  const totalCount = group.rows.length;
  if (expanded || totalCount <= GROUP_CAP) {
    return { ...group, totalCount, hiddenCount: 0, firstHiddenId: null };
  }
  const head = group.rows.slice(0, GROUP_CAP);
  const selectedBelow = group.rows.slice(GROUP_CAP).find((row) => row.selected);
  const rows = isNil(selectedBelow) ? head : [...head, selectedBelow];
  return {
    ...group,
    rows,
    totalCount,
    hiddenCount: totalCount - rows.length,
    firstHiddenId:
      group.rows.slice(GROUP_CAP).find((row) => !row.selected)?.id ?? null,
  };
}

function showAllId(groupId: string): string {
  return `${groupId}:show-all`;
}

type CappedGroup<T> = PillGroup<T> & {
  totalCount: number;
  hiddenCount: number;
  firstHiddenId: string | null;
};

export type PillIcon =
  | { kind: 'credits'; icon: LucideIcon }
  | { kind: 'tier'; emoji: string }
  | { kind: 'key'; logoUrl: string; name: string };

type PillRow<T> = {
  id: string;
  value: T;
  name: string;
  icon: PillIcon;
  isDefault: boolean;
  selected: boolean;
  searchText: string;
  footer: { title: string; facts: string; capabilities: string };
};

export type PillGroup<T> = {
  id: string;
  heading: string;
  rows: PillRow<T>[];
};

export type PillCurrent = {
  label: string;
  icon: PillIcon | null;
  warn: boolean;
};

type PillRowView = Omit<PillRow<unknown>, 'value'>;

type ModelPillPickerProps<T> = {
  groups: PillGroup<T>[];
  current: PillCurrent;
  isError: boolean;
  onRetry: () => void;
  onPick: (value: T) => void;
  disabled: boolean;
};
