import { ApFunction } from '@activepieces/core-formula';
import { t } from 'i18next';
import { SearchXIcon } from 'lucide-react';
import { KeyboardEvent, useMemo, useState } from 'react';

import {
  FUNCTION_CATEGORIES,
  FunctionCategory,
  FunctionList,
  functionCatalog,
  useFunctionListNavigation,
} from '@/app/builder/piece-properties/text-input-with-mentions/components/function-list';
import { SearchInput } from '@/components/custom/search-input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { useBuilderStateContext } from '../builder-hooks';

const FunctionsTab = ({ onInserted }: FunctionsTabProps) => {
  const functionInsertTarget = useBuilderStateContext(
    (state) => state.functionInsertTarget,
  );
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const groups = useMemo(
    () => functionCatalog.search({ query: search, category }),
    [search, category],
  );
  const navigation = useFunctionListNavigation({ groups });

  const insert = (fn: ApFunction) => {
    functionInsertTarget?.insertFunction(fn);
    onInserted();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      navigation.move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (navigation.activeFunction) insert(navigation.activeFunction);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (search !== '') {
        setSearch('');
      } else {
        functionInsertTarget?.focus();
      }
    }
  };

  return (
    <div className="flex flex-col gap-2 h-full">
      <div className="px-5">
        <SearchInput
          onChange={setSearch}
          value={search}
          placeholder={t('Search functions')}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsSearchFocused(true)}
          onBlur={() => setIsSearchFocused(false)}
        />
      </div>
      <div className="px-5">
        <Tabs
          value={category}
          onValueChange={(value) => setCategory(toCategoryFilter(value))}
        >
          <TabsList size="sm">
            {CATEGORY_FILTERS.map((filter) => (
              <TabsTrigger key={filter} value={filter} size="sm">
                {filter === 'all'
                  ? t('All')
                  : functionCatalog.categoryLabel(filter)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <ScrollArea className="flex-1 w-full">
        {groups.length === 0 ? (
          <div className="flex items-center justify-center gap-2 mt-5 flex-col">
            <SearchXIcon className="w-[35px] h-[35px]" />
            <div className="text-center font-semibold">
              {t('No matching functions')}
            </div>
            <div className="text-center">{t('Try adjusting your search')}</div>
          </div>
        ) : (
          <FunctionList
            groups={groups}
            navigation={navigation}
            onSelect={insert}
            className="pb-2"
            groupLabelClassName="px-5 bg-gray-1"
            rowClassName="mx-2 px-3 rounded-md hover:bg-gray-4"
            showActive={isSearchFocused}
          />
        )}
      </ScrollArea>
    </div>
  );
};

function toCategoryFilter(value: string): CategoryFilter {
  return CATEGORY_FILTERS.find((filter) => filter === value) ?? 'all';
}

const CATEGORY_FILTERS: CategoryFilter[] = ['all', ...FUNCTION_CATEGORIES];

type CategoryFilter = FunctionCategory | 'all';

type FunctionsTabProps = {
  onInserted: () => void;
};

FunctionsTab.displayName = 'FunctionsTab';
export { FunctionsTab };
