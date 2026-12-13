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
  const groupOffsets = groups.reduce<number[]>(
    (offsets, group, i) => [
      ...offsets,
      i === 0 ? 0 : offsets[i - 1] + groups[i - 1].functions.length,
    ],
    [],
  );

  return (
    <>
      <div ref={listRef} id={listId} role="listbox" className={className}>
        {groups.map((group, groupIdx) => (
          <div key={group.category} role="group">
            <div
              className={cn(
                'py-1 text-xs font-semibold text-gray-11 sticky top-0 z-10',
                groupLabelClassName,
              )}
            >
              {categoryLabel(group.category)}
            </div>
            {group.functions.map((fn, fnIdx) => {
              const idx = groupOffsets[groupIdx] + fnIdx;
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
          anchorLeft={
            cardAnchor.left - CARD_WIDTH - CARD_GAP >= CARD_GAP
              ? cardAnchor.left - CARD_WIDTH - CARD_GAP
              : cardAnchor.right + CARD_GAP
          }
        />
      )}
    </>
  );
}

export function useFunctionListNavigation({
  groups,
  startActive,
}: UseFunctionListNavigationParams) {
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const startIndex = startActive ? 0 : NO_ACTIVE_INDEX;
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
    activate({ index, anchor: row?.getBoundingClientRect() ?? null });
  };

  const hideCard = () => {
    setState({ ...current, anchor: null });
  };

  const activeFunction =
    current.index === NO_ACTIVE_INDEX
      ? null
      : functions.at(current.index) ?? null;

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
  };
}

function search({ query, category }: SearchParams): FunctionGroup[] {
  const normalized = query.trim().toLowerCase();
  const inCategory = AP_FUNCTIONS.filter(
    (fn) => category === 'all' || fn.category === category,
  );
  const nameMatches = inCategory.filter((fn) =>
    fn.name.toLowerCase().includes(normalized),
  );
  const descriptionMatches =
    normalized.length >= DESCRIPTION_SEARCH_MIN_LENGTH
      ? inCategory.filter(
          (fn) =>
            !nameMatches.includes(fn) &&
            fn.description.toLowerCase().includes(normalized),
        )
      : [];
  const matches = [...nameMatches, ...descriptionMatches];
  return categories()
    .map((groupCategory) => ({
      category: groupCategory,
      functions: matches.filter((fn) => fn.category === groupCategory),
    }))
    .filter((group) => group.functions.length > 0);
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
  startActive: boolean;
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

export const functionCatalog = { search, categories, categoryLabel };

export type FunctionCategory = ApFunction['category'];

export type FunctionGroup = {
  category: FunctionCategory;
  functions: ApFunction[];
};

export type FunctionListNavigation = ReturnType<
  typeof useFunctionListNavigation
>;
