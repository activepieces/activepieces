import { isNil } from '@activepieces/core-utils';
import { AgentToolChoices } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ReactNode } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Label } from '@/components/ui/label';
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

import { toolSourcesApi, ToolSourceOption } from './tool-sources-api';
import { TOOL_JOBS, ToolJob, toolSourcesUtils } from './tool-sources-utils';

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
        className="flex w-72 flex-col gap-3 p-3"
        data-testid="tool-sources-menu"
      >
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
  const id = `tool-source-${job}`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{jobLabel(job)}</Label>
      <Select
        value={choice}
        onValueChange={(next) =>
          onChange(toolSourcesUtils.withChoice({ value, job, choice: next }))
        }
      >
        <SelectTrigger id={id} size="sm">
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
  );
}

function jobLabel(job: ToolJob): string {
  switch (job) {
    case 'search':
      return t('Search with');
    case 'images':
      return t('Images with');
    case 'scrape':
      return t('Scrape with');
  }
}

type ToolSourcesMenuProps = {
  projectId: string | null | undefined;
  value: AgentToolChoices | null | undefined;
  onChange: (next: AgentToolChoices | null) => void;
  trigger: ReactNode;
  disabled?: boolean;
};
