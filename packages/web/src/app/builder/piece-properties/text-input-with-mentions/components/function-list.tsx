import { AP_FUNCTIONS, ApFunction } from '@activepieces/core-formula';
import { t } from 'i18next';
import { useId, useMemo, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

import { FunctionTooltipCard } from './function-hover-popover';

const CARD_WIDTH = 320;
const CARD_GAP = 8;
const DESCRIPTION_SEARCH_MIN_LENGTH = 3;

export function FunctionList({
  groups,
  navigation,
  onSelect,
  className,
  groupLabelClassName,
  rowClassName,
}: FunctionListProps) {
  const { listRef, listId, activeIndex, cardAnchor, activeFunction } =
    navigation;
  let nextIndex = 0;
  const indexedGroups = groups.map((group) => ({
    ...group,
    labelId: `${listId}-${group.category}`,
    rows: group.functions.map((fn) => ({ fn, index: nextIndex++ })),
  }));

  return (
    <>
      <div ref={listRef} id={listId} role="listbox" className={className}>
        {indexedGroups.map((group) => (
          <div
            key={group.category}
            role="group"
            aria-labelledby={group.labelId}
          >
            <div
              id={group.labelId}
              className={cn(
                'py-1 text-xs font-semibold text-gray-11 sticky top-0 z-10',
                groupLabelClassName,
              )}
            >
              {categoryLabel(group.category)}
            </div>
            {group.rows.map(({ fn, index: idx }) => {
              const isActive = idx === activeIndex;
              return (
                <div
                  key={fn.name}
                  data-idx={idx}
                  id={optionId({ listId, index: idx })}
                  role="option"
                  aria-selected={isActive}
                  className={cn(
                    'flex items-center gap-2 py-2 cursor-pointer scroll-mt-8',
                    isActive && 'bg-gray-4',
                    rowClassName,
                  )}
                  onMouseEnter={(e) =>
                    navigation.activate({
                      index: idx,
                      anchor: e.currentTarget.getBoundingClientRect(),
                    })
                  }
                  onMouseLeave={navigation.hideCard}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSelect(fn)}
                >
                  <span
                    className={cn(
                      'text-xs font-mono font-medium px-1.5 py-0.5 rounded-md border shrink-0',
                      CATEGORY_COLORS[fn.category],
                    )}
                  >
                    {fn.name}
                  </span>
                  <span className="text-gray-11 text-xs truncate">
                    {fn.description}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {activeFunction && cardAnchor && (
        <FunctionTooltipCard
          fnDef={activeFunction}
          errorMessage={null}
          centered={true}
          anchorTop={cardAnchor.top}
          anchorBottom={cardAnchor.bottom}
          anchorLeft={cardLeft({ anchor: cardAnchor })}
        />
      )}
    </>
  );
}

export function useFunctionListNavigation({
  groups,
  startIndex,
}: UseFunctionListNavigationParams) {
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const functions = useMemo(
    () => groups.flatMap((group) => group.functions),
    [groups],
  );
  const [state, setState] = useState<NavigationState>({
    groups,
    index: startIndex,
    anchor: null,
  });
  const current: NavigationState =
    state.groups === groups
      ? state
      : { groups, index: startIndex, anchor: null };

  const activate = ({ index, anchor }: ActivateParams) => {
    setState({ groups, index, anchor });
  };

  const move = (delta: number) => {
    if (functions.length === 0) {
      return;
    }
    const index = Math.min(
      Math.max(current.index + delta, 0),
      functions.length - 1,
    );
    const row = listRef.current?.querySelector<HTMLElement>(
      `[data-idx="${index}"]`,
    );
    row?.scrollIntoView({ block: 'nearest' });
    activate({ index, anchor: current.anchor });
    requestAnimationFrame(() =>
      activate({ index, anchor: row?.getBoundingClientRect() ?? null }),
    );
  };

  const hideCard = () => {
    setState({ ...current, anchor: null });
  };

  const activeFunction =
    current.index === NO_ACTIVE_INDEX
      ? null
      : functions.at(current.index) ?? null;

  const handleKeyDown = ({
    event,
    onSelect,
    onEscape,
  }: HandleKeyDownParams) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter' && activeFunction) {
      event.preventDefault();
      event.stopPropagation();
      onSelect(activeFunction);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onEscape();
    }
  };

  return {
    listRef,
    listId,
    activeIndex: current.index,
    activeOptionId: activeFunction
      ? optionId({ listId, index: current.index })
      : undefined,
    activeFunction,
    cardAnchor: current.anchor,
    activate,
    move,
    hideCard,
    handleKeyDown,
  };
}

function search({ query, category }: SearchParams): FunctionGroup[] {
  const normalized = query.trim().toLowerCase();
  const inCategory = AP_FUNCTIONS.filter(
    (fn) => category === 'all' || fn.category === category,
  );
  const matches = inCategory
    .map((fn) => ({ fn, rank: matchRank({ fn, query: normalized }) }))
    .filter(({ rank }) => rank !== null)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map(({ fn }) => fn);
  const groupOrder = [...new Set(matches.map((fn) => fn.category))];
  return groupOrder.map((groupCategory) => ({
    category: groupCategory,
    functions: matches.filter((fn) => fn.category === groupCategory),
  }));
}

function matchRank({ fn, query }: { fn: ApFunction; query: string }) {
  const name = fn.name.toLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.includes(query)) return 2;
  const searchesDescription = query.length >= DESCRIPTION_SEARCH_MIN_LENGTH;
  if (searchesDescription && fn.description.toLowerCase().includes(query)) {
    return 3;
  }
  return null;
}

function preselectIndex({
  groups,
  query,
  nameMatchOnly,
}: PreselectIndexParams): number {
  const normalized = query.trim().toLowerCase();
  if (normalized === '') {
    return NO_ACTIVE_INDEX;
  }
  if (!nameMatchOnly) {
    return 0;
  }
  const first = groups.at(0)?.functions.at(0);
  return first?.name.toLowerCase().includes(normalized) ? 0 : NO_ACTIVE_INDEX;
}

function cardLeft({ anchor }: { anchor: DOMRect }): number {
  const leftOfRow = anchor.left - CARD_WIDTH - CARD_GAP;
  if (leftOfRow >= CARD_GAP) {
    return leftOfRow;
  }
  const rightOfRow = anchor.right + CARD_GAP;
  return rightOfRow;
}

function categories(): FunctionCategory[] {
  return [...new Set(AP_FUNCTIONS.map((fn) => fn.category))];
}

function optionId({ listId, index }: { listId: string; index: number }) {
  return `${listId}-option-${index}`;
}

function categoryLabel(category: FunctionCategory): string {
  switch (category) {
    case 'text':
      return t('Text');
    case 'number':
      return t('Number');
    case 'date':
      return t('Date');
    case 'list':
      return t('List');
    case 'logic':
      return t('Logic');
  }
}

const CATEGORY_COLORS: Record<FunctionCategory, string> = {
  text: 'bg-swatch-11-surface text-swatch-11-ink border-swatch-11-line',
  number: 'bg-swatch-8-surface text-swatch-8-ink border-swatch-8-line',
  date: 'bg-swatch-5-surface text-swatch-5-ink border-swatch-5-line',
  list: 'bg-swatch-3-surface text-swatch-3-ink border-swatch-3-line',
  logic: 'bg-swatch-6-surface text-swatch-6-ink border-swatch-6-line',
};

const NO_ACTIVE_INDEX = -1;

type UseFunctionListNavigationParams = {
  groups: FunctionGroup[];
  startIndex: number;
};

type HandleKeyDownParams = {
  event: {
    key: string;
    preventDefault: () => void;
    stopPropagation: () => void;
  };
  onSelect: (fn: ApFunction) => void;
  onEscape: () => void;
};

type PreselectIndexParams = {
  groups: FunctionGroup[];
  query: string;
  nameMatchOnly: boolean;
};

type NavigationState = {
  groups: FunctionGroup[];
  index: number;
  anchor: DOMRect | null;
};

type ActivateParams = {
  index: number;
  anchor: DOMRect | null;
};

type SearchParams = {
  query: string;
  category: FunctionCategory | 'all';
};

type FunctionListProps = {
  groups: FunctionGroup[];
  navigation: FunctionListNavigation;
  onSelect: (fn: ApFunction) => void;
  className?: string;
  groupLabelClassName?: string;
  rowClassName?: string;
};

export const functionCatalog = {
  search,
  categories,
  categoryLabel,
  preselectIndex,
};

export type FunctionCategory = ApFunction['category'];

export type FunctionGroup = {
  category: FunctionCategory;
  functions: ApFunction[];
};

export type FunctionListNavigation = ReturnType<
  typeof useFunctionListNavigation
>;
