import { isNil } from '@activepieces/core-utils';
import { Trans } from 'react-i18next';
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
    if (typeof name !== 'string') {
      throw new Error(`Success toast "${verb}" got no name`);
    }
    const shortName = shorten(name);
    if (isNil(shortName)) {
      return;
    }
    toast.success(MESSAGES[verb](shortName), { id: `${verb}:${shortName}` });
  } catch (error) {
    errorReporting.report({ error, source: 'success-toast' });
  }
}

function shorten(name: string): string | null {
  if (name.trim().length === 0) {
    return null;
  }
  const characters = Array.from(name.trim());
  return characters.length <= MAX_NAME_LENGTH
    ? characters.join('')
    : `${characters.slice(0, MAX_NAME_LENGTH).join('')}…`;
}

const BOLD = { b: <span className="font-semibold" /> };

// i18n:extract (packages/web/i18next-parser.config.js) treats bold('...') like t('...').
function bold(key: string) {
  return function message(name: string) {
    return <Trans i18nKey={key} values={{ name }} components={BOLD} />;
  };
}

const MESSAGES = {
  created: bold('<b>{name}</b> created'),
  updated: bold('<b>{name}</b> updated'),
  saved: bold('<b>{name}</b> saved'),
  deleted: bold('<b>{name}</b> deleted'),
  added: bold('<b>{name}</b> added'),
  removed: bold('<b>{name}</b> removed'),
  enabled: bold('<b>{name}</b> enabled'),
  disabled: bold('<b>{name}</b> disabled'),
  activated: bold('<b>{name}</b> activated'),
  deactivated: bold('<b>{name}</b> deactivated'),
  pinned: bold('<b>{name}</b> pinned'),
  unpinned: bold('<b>{name}</b> unpinned'),
  synced: bold('<b>{name}</b> synced'),
  refreshed: bold('<b>{name}</b> refreshed'),
  cleared: bold('<b>{name}</b> cleared'),
  revoked: bold('<b>{name}</b> revoked'),
  reset: bold('<b>{name}</b> reset'),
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
