import { isNil } from '@activepieces/core-utils';
import { AgentToolChoices } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Check,
  Globe,
  ImageIcon,
  LucideIcon,
  RotateCcw,
  Search,
} from 'lucide-react';
import { KeyboardEvent } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { toolSourcesApi, ToolSourceOption } from './tool-sources-api';
import {
  DEFAULT_TOOL_CHOICE,
  TOOL_JOBS,
  ToolJob,
  toolSourcesUtils,
} from './tool-sources-utils';

export function ToolSourcesMenuItems({
  projectId,
  value,
  onChange,
}: ToolSourcesMenuItemsProps) {
  const sources = useQuery({
    queryKey: ['agent-tool-sources', projectId],
    queryFn: () => toolSourcesApi.list({ projectId: projectId ?? '' }),
    enabled: !isNil(projectId),
  });
  const options = sources.data;
  return (
    <>
      <DropdownMenuLabel className="text-xs font-medium text-gray-11">
        {t('Tools')}
      </DropdownMenuLabel>
      {sources.isLoadingError ? (
        <div className="px-2 py-1.5">
          <DataFetchErrorState
            variant="inline"
            entity={t('tool sources')}
            onRetry={() => sources.refetch()}
          />
        </div>
      ) : isNil(options) ? (
        TOOL_JOBS.map((job) => <Skeleton key={job} className="mx-2 my-1 h-7" />)
      ) : (
        TOOL_JOBS.map((job) => (
          <ToolJobSubmenu
            key={job}
            job={job}
            options={options[job]}
            value={value}
            onChange={onChange}
          />
        ))
      )}
      {!isNil(value) && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onChange(null)}>
            <RotateCcw className="size-4" />
            {t('Use platform defaults')}
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

function ToolJobSubmenu({
  job,
  options,
  value,
  onChange,
}: {
  job: ToolJob;
  options: ToolSourceOption[];
  value: AgentToolChoices | null | undefined;
  onChange: (next: AgentToolChoices | null) => void;
}) {
  const choice = toolSourcesUtils.choiceOf({ value, job });
  const custom = choice !== DEFAULT_TOOL_CHOICE;
  const stale = toolSourcesUtils.isStale({ options, choice });
  const picked = options.find((option) => option.value === choice);
  const { label, Icon } = jobInfo(job);
  const shown = custom && !stale ? picked?.label ?? t('Default') : t('Default');
  const pick = (next: string) =>
    onChange(toolSourcesUtils.withChoice({ value, job, choice: next }));
  const onlyBuiltIn = options.every((option) =>
    BUILT_IN_CHOICES.includes(option.value),
  );
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid={`tool-source-${job}`}>
        <Icon className="size-4 text-gray-11" />
        <span className="shrink-0">{label}</span>
        <span
          className={cn(
            'ml-auto max-w-40 truncate pl-3 text-xs',
            custom ? 'text-accent-11' : 'text-gray-11',
          )}
        >
          {shown}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent
          className="w-72 p-0"
          data-testid={`tool-source-${job}-options`}
        >
          <Command onKeyDown={keepKeysInSearch}>
            <CommandInput placeholder={t('Search sources...')} autoFocus />
            <CommandList className="max-h-72">
              <CommandEmpty>{t('No sources match')}</CommandEmpty>
              <CommandGroup>
                {options.map((option) => (
                  <SourceItem
                    key={option.value}
                    option={option}
                    selected={!stale && option.value === choice}
                    onSelect={() => pick(option.value)}
                  />
                ))}
              </CommandGroup>
              {stale && (
                <p className="px-3 pb-2 text-xs text-warning-11">
                  {t(
                    'The picked source is no longer set up, so the default is used.',
                  )}
                </p>
              )}
              {onlyBuiltIn && (
                <p className="border-t border-gray-6 px-3 py-2 text-xs text-gray-11">
                  {t('Admins can add more sources under AI providers.')}
                </p>
              )}
            </CommandList>
          </Command>
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

function SourceItem({
  option,
  selected,
  onSelect,
}: {
  option: ToolSourceOption;
  selected: boolean;
  onSelect: () => void;
}) {
  const detail =
    option.value === DEFAULT_TOOL_CHOICE
      ? toolSourcesUtils.defaultDetail(option.label)
      : null;
  return (
    <CommandItem
      value={option.value}
      keywords={[option.label]}
      onSelect={onSelect}
      className="items-start gap-2"
    >
      <Check
        className={cn(
          'mt-0.5 size-4 shrink-0',
          selected ? 'opacity-100' : 'opacity-0',
        )}
      />
      <span className="flex min-w-0 flex-col">
        <span className="break-words">
          {isNil(detail) ? option.label : t('Platform default')}
        </span>
        {!isNil(detail) && (
          <span className="break-words text-xs text-gray-11">{detail}</span>
        )}
      </span>
    </CommandItem>
  );
}

function keepKeysInSearch(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Escape') {
    event.stopPropagation();
  }
}

function jobInfo(job: ToolJob): { label: string; Icon: LucideIcon } {
  switch (job) {
    case 'search':
      return { label: t('Web search'), Icon: Search };
    case 'images':
      return { label: t('Images'), Icon: ImageIcon };
    case 'scrape':
      return { label: t('Web scraping'), Icon: Globe };
  }
}

const BUILT_IN_CHOICES = ['default', 'model', 'fetch'];

type ToolSourcesMenuItemsProps = {
  projectId: string | null | undefined;
  value: AgentToolChoices | null | undefined;
  onChange: (next: AgentToolChoices | null) => void;
};
