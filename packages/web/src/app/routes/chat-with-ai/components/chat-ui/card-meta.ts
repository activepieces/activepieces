import { t } from 'i18next';

function join(
  values: Array<string | false | null | undefined>,
): string | undefined {
  const parts = values.filter((value): value is string => Boolean(value));
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

function failedTitle(actionName: string | undefined, appName?: string): string {
  const name = actionName?.trim();
  if (!name || RAW_ID.test(name)) return t("Couldn't finish this step");
  const words = name.split(/\s+/);
  if (!ACTION_VERBS.has(words[0].toLowerCase())) {
    return t("Couldn't run {action}", { action: name });
  }
  const appWords = new Set(appName?.split(/\s+/));
  const action = words
    .map((word) =>
      /^[A-Z][a-z]+$/.test(word) && !appWords.has(word)
        ? word.toLowerCase()
        : word,
    )
    .join(' ');
  return t("Couldn't {action}", { action });
}

function reason(text: string | undefined): string | undefined {
  const cleaned = text
    ?.replace(/^[❌⏳✅]\s*/u, '')
    .split('\n\nRetry suggestion:')[0]
    .trim();
  return cleaned || undefined;
}

const RAW_ID = /^[\w.-]*_[\w.-]*$/;

const ACTION_VERBS = new Set(
  `add append approve archive ask assign attach book call cancel change charge
  check classify clear close comment complete convert copy create delete
  disable download duplicate edit enable export extract fetch find follow
  forward generate get import insert invite list look lookup make mark merge
  move notify open parse pin post publish read refund remove rename reply
  request reschedule retrieve run save schedule search send set share start
  stop submit subscribe summarize sync tag transcribe transfer translate
  unsubscribe update upload upsert write`.split(/\s+/),
);

export const cardMeta = { join, failedTitle, reason };
