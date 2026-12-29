import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { z } from 'zod';
import {
  callClickUpApi,
  callClickupGetTask,
  listAccessibleCustomFields,
} from './index';
import { ClickupWorkspace } from './models';
import { clickUpRateLimit } from './rate-limit';

function createLookups({ accessToken }: { accessToken: string }): RunLookups {
  return {
    userTimezone: once(() => fetchUserTimezone(accessToken)),
    workspaces: once(() => fetchWorkspaces(accessToken)),
    listFields: (listId) => fetchListFields({ accessToken, listId }),
    taskFields: (taskId) => fetchTaskFields({ accessToken, taskId }),
  };
}

function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending = pending ?? load();
    return pending;
  };
}

async function fetchUserTimezone(accessToken: string): Promise<string> {
  const timezone = await readOr({
    fallback: undefined,
    read: () => readTimezone({ accessToken, retriesLeft: 1 }),
  });
  return timezone && isKnownTimezone(timezone) ? timezone : 'UTC';
}

async function readTimezone({
  accessToken,
  retriesLeft,
}: {
  accessToken: string;
  retriesLeft: number;
}): Promise<string | undefined> {
  try {
    const { body } = await callClickUpApi<{ user?: { timezone?: string } }>(
      HttpMethod.GET,
      'user',
      accessToken,
      undefined
    );
    return body.user?.timezone;
  } catch (error) {
    if (!isServerError(error)) {
      throw error;
    }
    if (retriesLeft === 0) {
      throw new TimezoneError(
        `ClickUp could not return your time zone, which is needed to save the right date, so nothing was changed. Try again later. ${error.message}`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, SERVER_ERROR_DELAY_MS));
    return readTimezone({ accessToken, retriesLeft: retriesLeft - 1 });
  }
}

function isServerError(error: unknown): error is HttpError {
  return error instanceof HttpError && error.response.status >= 500;
}

function isKnownTimezone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

async function fetchWorkspaces(
  accessToken: string
): Promise<ClickupWorkspace[]> {
  const { body } = await clickUpRateLimit.retry({
    request: () =>
      callClickUpApi<{ teams: ClickupWorkspace[] }>(
        HttpMethod.GET,
        'team',
        accessToken,
        undefined
      ),
  });
  return body.teams;
}

function fetchListFields({
  accessToken,
  listId,
}: {
  accessToken: string;
  listId: string;
}): Promise<CustomField[]> {
  return readOr({
    fallback: [],
    read: async () => {
      const { fields } = await listAccessibleCustomFields(accessToken, listId);
      return fields ?? [];
    },
  });
}

function fetchTaskFields({
  accessToken,
  taskId,
}: {
  accessToken: string;
  taskId: string;
}): Promise<CustomField[]> {
  return readOr({
    fallback: [],
    read: async () => {
      const task = await callClickupGetTask(accessToken, taskId);
      const fields = taskFieldsSchema.safeParse(task.custom_fields);
      return fields.success ? fields.data : [];
    },
  });
}

async function readOr<T>({
  read,
  fallback,
}: {
  read: () => Promise<T>;
  fallback: T;
}): Promise<T> {
  try {
    return await clickUpRateLimit.retry({ request: read });
  } catch (error) {
    if (
      clickUpRateLimit.isRateLimited(error) ||
      error instanceof TimezoneError
    ) {
      throw error;
    }
    return fallback;
  }
}

class TimezoneError extends Error {}

const SERVER_ERROR_DELAY_MS = 2_000;

const taskFieldsSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    type: z.string(),
    type_config: z.record(z.string(), z.unknown()).optional(),
  })
);

export const clickupRunLookups = { create: createLookups };

export type CustomField = {
  id: string;
  name: string;
  type: string;
  type_config?: Record<string, unknown>;
};
export type RunLookups = {
  userTimezone: () => Promise<string>;
  workspaces: () => Promise<ClickupWorkspace[]>;
  listFields: (listId: string) => Promise<CustomField[]>;
  taskFields: (taskId: string) => Promise<CustomField[]>;
};
