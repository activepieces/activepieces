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
  const appWords = new Set(appName?.split(/\s+/));
  const action = name
    .split(/\s+/)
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

export const cardMeta = { join, failedTitle, reason };
