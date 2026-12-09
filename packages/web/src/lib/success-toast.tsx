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

const MESSAGES = {
  created: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> created"
      values={{ name }}
      components={BOLD}
    />
  ),
  updated: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> updated"
      values={{ name }}
      components={BOLD}
    />
  ),
  saved: (name: string) => (
    <Trans i18nKey="<b>{name}</b> saved" values={{ name }} components={BOLD} />
  ),
  deleted: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> deleted"
      values={{ name }}
      components={BOLD}
    />
  ),
  added: (name: string) => (
    <Trans i18nKey="<b>{name}</b> added" values={{ name }} components={BOLD} />
  ),
  removed: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> removed"
      values={{ name }}
      components={BOLD}
    />
  ),
  enabled: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> enabled"
      values={{ name }}
      components={BOLD}
    />
  ),
  disabled: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> disabled"
      values={{ name }}
      components={BOLD}
    />
  ),
  activated: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> activated"
      values={{ name }}
      components={BOLD}
    />
  ),
  deactivated: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> deactivated"
      values={{ name }}
      components={BOLD}
    />
  ),
  pinned: (name: string) => (
    <Trans i18nKey="<b>{name}</b> pinned" values={{ name }} components={BOLD} />
  ),
  unpinned: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> unpinned"
      values={{ name }}
      components={BOLD}
    />
  ),
  synced: (name: string) => (
    <Trans i18nKey="<b>{name}</b> synced" values={{ name }} components={BOLD} />
  ),
  refreshed: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> refreshed"
      values={{ name }}
      components={BOLD}
    />
  ),
  cleared: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> cleared"
      values={{ name }}
      components={BOLD}
    />
  ),
  revoked: (name: string) => (
    <Trans
      i18nKey="<b>{name}</b> revoked"
      values={{ name }}
      components={BOLD}
    />
  ),
  reset: (name: string) => (
    <Trans i18nKey="<b>{name}</b> reset" values={{ name }} components={BOLD} />
  ),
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
