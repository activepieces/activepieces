import { isNil } from '@activepieces/core-utils';
import { AgentToolChoices } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Globe, ImageIcon, LucideIcon, Search } from 'lucide-react';
import { ReactNode } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { toolSourcesApi, ToolSourceOption } from './tool-sources-api';
import {
  DEFAULT_TOOL_CHOICE,
  TOOL_JOBS,
  ToolJob,
  toolSourcesUtils,
} from './tool-sources-utils';

export function ToolSourcesMenu({
  projectId,
  value,
  onChange,
  trigger,
  disabled,
}: ToolSourcesMenuProps) {
  const sources = useQuery({
    queryKey: ['agent-tool-sources', projectId],
    queryFn: () => toolSourcesApi.list({ projectId: projectId ?? '' }),
    enabled: !isNil(projectId),
  });
  const options = sources.data;
  return (
    <Popover>
      <PopoverTrigger asChild disabled={disabled}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex w-96 max-w-[calc(100vw-2rem)] flex-col p-0"
        data-testid="tool-sources-menu"
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-6 px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-gray-12">
              {t('Tool sources')}
            </span>
            <span className="text-xs text-gray-11">
              {t('Where the agent searches, makes images and reads pages.')}
            </span>
          </div>
          {!isNil(value) && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => onChange(null)}
            >
              {t('Reset')}
            </Button>
          )}
        </div>
        <div className="flex flex-col gap-3 p-4">
          {sources.isLoadingError ? (
            <DataFetchErrorState
              variant="inline"
              entity={t('tool sources')}
              onRetry={() => sources.refetch()}
            />
          ) : isNil(options) ? (
            TOOL_JOBS.map((job) => <Skeleton key={job} className="h-14" />)
          ) : (
            TOOL_JOBS.map((job) => (
              <ToolSourceRow
                key={job}
                job={job}
                options={options[job]}
                value={value}
                onChange={onChange}
              />
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ToolSourceRow({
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
  const stale = toolSourcesUtils.isStale({ options, choice });
  const { label, Icon } = jobInfo(job);
  const id = `tool-source-${job}`;
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-accent-3 text-accent-11">
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium text-gray-12">
          {label}
        </label>
        <Select
          value={choice}
          onValueChange={(next) =>
            onChange(toolSourcesUtils.withChoice({ value, job, choice: next }))
          }
        >
          <SelectTrigger
            id={id}
            size="sm"
            className={cn(
              'w-full bg-gray-1 text-xs *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate',
              choice !== DEFAULT_TOOL_CHOICE &&
                'border-accent-7 text-accent-11',
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
            {stale && (
              <SelectItem value={choice}>
                {t('No longer set up, uses the default')}
              </SelectItem>
            )}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function jobInfo(job: ToolJob): { label: string; Icon: LucideIcon } {
  switch (job) {
    case 'search':
      return { label: t('Search with'), Icon: Search };
    case 'images':
      return { label: t('Images with'), Icon: ImageIcon };
    case 'scrape':
      return { label: t('Scrape with'), Icon: Globe };
  }
}

type ToolSourcesMenuProps = {
  projectId: string | null | undefined;
  value: AgentToolChoices | null | undefined;
  onChange: (next: AgentToolChoices | null) => void;
  trigger: ReactNode;
  disabled?: boolean;
};
