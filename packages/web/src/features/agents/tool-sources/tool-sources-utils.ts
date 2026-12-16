import { isNil } from '@activepieces/core-utils';
import { AgentToolChoices } from '@activepieces/shared';

import { ToolSourceOption } from './tool-sources-api';

function choiceOf({
  value,
  job,
}: {
  value: AgentToolChoices | null | undefined;
  job: ToolJob;
}): string {
  return value?.[job] ?? DEFAULT_TOOL_CHOICE;
}

function withChoice({
  value,
  job,
  choice,
}: {
  value: AgentToolChoices | null | undefined;
  job: ToolJob;
  choice: string;
}): AgentToolChoices | null {
  const next: AgentToolChoices = {
    ...(value ?? {}),
    [job]: choice === DEFAULT_TOOL_CHOICE ? undefined : choice,
  };
  const kept = Object.entries(next).filter(([, picked]) => !isNil(picked));
  return kept.length === 0 ? null : Object.fromEntries(kept);
}

function isStale({
  options,
  choice,
}: {
  options: ToolSourceOption[];
  choice: string;
}): boolean {
  return !options.some((option) => option.value === choice);
}

export const toolSourcesUtils = {
  choiceOf,
  withChoice,
  isStale,
};

export const DEFAULT_TOOL_CHOICE = 'default';

export const TOOL_JOBS = ['search', 'images', 'scrape'] as const;

export type ToolJob = (typeof TOOL_JOBS)[number];
