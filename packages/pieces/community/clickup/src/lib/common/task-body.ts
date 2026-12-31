import { clickupCustomFields } from './custom-fields';
import { clickupDueDate } from './due-date';
import { clickupRunLookups } from './run-lookups';

async function forCreate({
  accessToken,
  input,
}: {
  accessToken: string;
  input: CreateTaskInput;
}): Promise<Record<string, unknown>> {
  const lookups = clickupRunLookups.create({ accessToken });
  const [dates, customFields] = await Promise.all([
    clickupDueDate.toRequestDates({
      lookups,
      dueDate: input.due_date,
      includeDueTime: input.due_date_time,
      startDate: input.start_date,
      includeStartTime: input.start_date_time,
    }),
    clickupCustomFields.toRequestEntries({
      lookups,
      listId: input.list_id,
      workspaceId: input.workspace_id,
      values: input.custom_fields,
    }),
  ]);
  return {
    name: input.name,
    ...statusAndPriority(input),
    ...(hasEntries(input.assignee_id) ? { assignees: input.assignee_id } : {}),
    ...descriptionBody(input),
    ...dates,
    ...(input.time_estimate ? { time_estimate: input.time_estimate } : {}),
    ...(input.check_required_custom_fields
      ? { check_required_custom_fields: true }
      : {}),
    ...(customFields.length > 0 ? { custom_fields: customFields } : {}),
  };
}

function forUpdate(input: UpdateTaskInput): Record<string, unknown> {
  return {
    ...(isSet(input.name) ? { name: input.name } : {}),
    ...descriptionBody(input),
    ...statusAndPriority(input),
    ...(hasEntries(input.add_assignee) || hasEntries(input.rem_assignee)
      ? {
          assignees: {
            add: input.add_assignee ?? [],
            rem: input.rem_assignee ?? [],
          },
        }
      : {}),
  };
}

function descriptionBody({
  description,
  is_markdown,
}: {
  description?: string | null;
  is_markdown?: boolean | null;
}): Record<string, unknown> {
  if (!description) {
    return {};
  }
  return is_markdown && description.trim() !== ''
    ? { markdown_content: description }
    : { description };
}

function statusAndPriority({
  status_id,
  priority_id,
}: {
  status_id?: unknown;
  priority_id?: unknown;
}): Record<string, unknown> {
  return {
    ...(isSet(status_id) ? { status: status_id } : {}),
    ...(isSet(priority_id) ? { priority: priority_id } : {}),
  };
}

function isSet(value: unknown): boolean {
  return value !== null && value !== undefined && value !== '';
}

function hasEntries(values: unknown): boolean {
  return Array.isArray(values) && values.length > 0;
}

export const clickupTaskBody = { forCreate, forUpdate };

type CreateTaskInput = {
  workspace_id?: unknown;
  list_id?: unknown;
  name: string;
  description?: string | null;
  is_markdown?: boolean | null;
  status_id?: unknown;
  priority_id?: unknown;
  assignee_id?: unknown;
  due_date?: string | null;
  due_date_time?: unknown;
  start_date?: string | null;
  start_date_time?: unknown;
  time_estimate?: number | null;
  check_required_custom_fields?: boolean | null;
  custom_fields?: Record<string, unknown> | null;
};
type UpdateTaskInput = {
  name?: string | null;
  description?: string | null;
  is_markdown?: boolean | null;
  status_id?: unknown;
  priority_id?: unknown;
  add_assignee?: unknown;
  rem_assignee?: unknown;
};
