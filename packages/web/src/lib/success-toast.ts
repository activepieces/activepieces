import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { toast } from 'sonner';

import { errorReporting } from '@/lib/error-reporting';

function show({ success, variables, data }: ShowParams): void {
  if (isNil(success)) {
    return;
  }
  try {
    const { verb, name } =
      typeof success === 'function'
        ? (success as SuccessResolver)(variables, data)
        : success;
    const shortName = shorten(name);
    if (isNil(shortName)) {
      return;
    }
    const message = MESSAGES[verb](shortName);
    toast.success(message, { id: message });
  } catch (error) {
    errorReporting.report({ error, source: 'success-toast' });
  }
}

function shorten(name: unknown): string | null {
  if (typeof name !== 'string' || name.trim().length === 0) {
    return null;
  }
  const characters = Array.from(name.trim());
  return characters.length <= MAX_NAME_LENGTH
    ? characters.join('')
    : `${characters.slice(0, MAX_NAME_LENGTH).join('')}…`;
}

const MESSAGES = {
  created: (name: string) => t('{name} created', { name }),
  updated: (name: string) => t('{name} updated', { name }),
  saved: (name: string) => t('{name} saved', { name }),
  deleted: (name: string) => t('{name} deleted', { name }),
  added: (name: string) => t('{name} added', { name }),
  removed: (name: string) => t('{name} removed', { name }),
  enabled: (name: string) => t('{name} enabled', { name }),
  disabled: (name: string) => t('{name} disabled', { name }),
  activated: (name: string) => t('{name} activated', { name }),
  deactivated: (name: string) => t('{name} deactivated', { name }),
  pinned: (name: string) => t('{name} pinned', { name }),
  unpinned: (name: string) => t('{name} unpinned', { name }),
  synced: (name: string) => t('{name} synced', { name }),
  refreshed: (name: string) => t('{name} refreshed', { name }),
  cleared: (name: string) => t('{name} cleared', { name }),
  revoked: (name: string) => t('{name} revoked', { name }),
  reset: (name: string) => t('{name} reset', { name }),
};

const MAX_NAME_LENGTH = 60;

type SuccessResolver = (variables: unknown, data: unknown) => SuccessMessage;

type ShowParams = {
  success: MutationSuccess | undefined;
  variables: unknown;
  data: unknown;
};

export type SuccessMessage = {
  verb: keyof typeof MESSAGES;
  name: string;
};

export type MutationSuccess =
  | SuccessMessage
  | ((variables: never, data: never) => SuccessMessage);

export const successToast = { show };
