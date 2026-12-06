import { ProjectWithLimits } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronsUpDown, Search } from 'lucide-react';

import { SearchableSelect } from '@/components/custom/searchable-select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { projectLook } from './all-items-cards';

export function SearchPill({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="flex h-8 w-[180px] shrink-0 items-center gap-2 rounded-full border border-gray-6 bg-gray-3 px-3">
      <Search size={14} className="shrink-0 text-gray-11" />
      <input
        value={value}
        aria-label={placeholder}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent text-xs leading-4 outline-none placeholder:text-gray-11"
      />
    </div>
  );
}

export function ProjectPicker({
  projects,
  value,
  onChange,
}: {
  projects: ProjectWithLimits[];
  value: string;
  onChange: (value: string) => void;
}) {
  if (projects.length < 2) return null;
  return (
    <SearchableSelect
      value={value}
      onChange={(next) => onChange(next ?? ALL_PROJECTS)}
      options={[
        { value: ALL_PROJECTS, label: t('All projects') },
        ...projects.map((project) => ({
          value: project.id,
          label: projectLook.name(project),
        })),
      ]}
      placeholder={t('Search projects')}
      variant="outline"
      triggerClassName="h-8 w-[170px] rounded-md text-sm font-normal"
    />
  );
}

export function SortMenu({
  value,
  onChange,
}: {
  value: AllItemsSort;
  onChange: (value: AllItemsSort) => void;
}) {
  const options = sortOptions();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex h-8 items-center gap-2 rounded-md border border-gray-6 px-3 text-sm leading-4 transition-colors hover:bg-gray-4"
        >
          {options.find((option) => option.value === value)?.label}
          <ChevronsUpDown size={14} className="text-gray-11" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            const picked = options.find((option) => option.value === next);
            if (picked) onChange(picked.value);
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function sortOptions(): { value: AllItemsSort; label: string }[] {
  return [
    { value: 'updated', label: t('Recently updated') },
    { value: 'created', label: t('Recently created') },
    { value: 'name', label: t('Name') },
  ];
}

function sortItems<Item>({
  items,
  sort,
  of,
}: {
  items: Item[];
  sort: AllItemsSort;
  of: (item: Item) => { name: string; created: string; updated: string };
}): Item[] {
  return [...items].sort((a, b) => {
    const left = of(a);
    const right = of(b);
    if (sort === 'name') return left.name.localeCompare(right.name);
    return new Date(right[sort]).getTime() - new Date(left[sort]).getTime();
  });
}

export const ALL_PROJECTS = 'all';

export const allItemsSort = { sortItems };

export type AllItemsSort = 'updated' | 'created' | 'name';
