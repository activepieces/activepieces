import { t } from 'i18next';

import { ProjectDeleteFailure } from '@/features/projects';
import { api } from '@/lib/api';

const MAX_NAMED_FAILURES = 3;

const DEFAULT_PROJECT_SERVER_MESSAGE =
  'Remove this project from default projects before deleting it';

export const projectDeleteUtils = {
  describeFailures: (failures: ProjectDeleteFailure[]): string => {
    const named = failures.slice(0, MAX_NAMED_FAILURES).map((failure) => ({
      name: failure.project.displayName,
      reason: failureReason(failure.error),
    }));
    const moreCount = failures.length - named.length;
    const reasons = new Set(
      failures.map((failure) => failureReason(failure.error)),
    );
    if (reasons.size === 1) {
      const [sharedReason] = reasons;
      if (sharedReason === DEFAULT_PROJECT_SERVER_MESSAGE) {
        return defaultProjectSentence(
          named.map(({ name }) => name),
          moreCount,
        );
      }
      const names = named.map(({ name }) => name).join(', ');
      if (!sharedReason) {
        return moreCount > 0
          ? t('{names} and {count} more', { names, count: moreCount })
          : names;
      }
      const sentence =
        moreCount > 0
          ? t("{names} and {count} more couldn't be deleted.", {
              names,
              count: moreCount,
            })
          : t("{names} couldn't be deleted.", { names });
      return `${sentence} ${sharedReason}`;
    }
    const sentences = named.map(({ name, reason }) => {
      if (reason === DEFAULT_PROJECT_SERVER_MESSAGE) {
        return defaultProjectSentence([name], 0);
      }
      return reason
        ? t('{name}: {reason}', { name, reason })
        : t("{names} couldn't be deleted.", { names: name });
    });
    if (moreCount > 0) {
      sentences.push(
        t("{count} more couldn't be deleted.", { count: moreCount }),
      );
    }
    return sentences.join(' ');
  },
};

function defaultProjectSentence(names: string[], moreCount: number): string {
  if (names.length === 1 && moreCount === 0) {
    return t(
      '{name} is a default project. Remove it from default projects in Admin › General first.',
      { name: names[0] },
    );
  }
  const list =
    moreCount > 0
      ? t('{names} and {count} more', {
          names: names.join(', '),
          count: moreCount,
        })
      : t('{names} and {last}', {
          names: names.slice(0, -1).join(', '),
          last: names[names.length - 1],
        });
  return t(
    '{names} are default projects. Remove them from default projects in Admin › General first.',
    { names: list },
  );
}

function failureReason(error: unknown): string | undefined {
  const status = api.isError(error) ? error.response?.status : undefined;
  const isClientError = status !== undefined && status >= 400 && status < 500;
  if (!isClientError) {
    return undefined;
  }
  const message = api.serverErrorMessage(error);
  if (message === DEFAULT_PROJECT_SERVER_MESSAGE) {
    return DEFAULT_PROJECT_SERVER_MESSAGE;
  }
  if (message === undefined) {
    return undefined;
  }
  return /[.!?]$/.test(message) ? message : `${message}.`;
}
