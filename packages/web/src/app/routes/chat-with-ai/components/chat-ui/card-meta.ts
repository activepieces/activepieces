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
  const action = isTitleCase(words)
    ? displayNameAsPhrase({ words, appName })
    : lowerFirstLetter(name);
  return t("Couldn't {action}", { action });
}

function isTitleCase(words: string[]): boolean {
  return (
    words.length > 1 &&
    words.every(
      (word) => CONNECTORS.has(word.toLowerCase()) || !/^\p{Ll}/u.test(word),
    )
  );
}

function displayNameAsPhrase({
  words,
  appName,
}: {
  words: string[];
  appName?: string;
}): string {
  const appWords = new Set(appName?.split(/\s+/));
  let afterConnector = false;
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && CONNECTORS.has(lower)) {
        afterConnector = true;
        return lower;
      }
      const afterArticle = ARTICLES.has(words[index - 1]?.toLowerCase());
      const plain = /^[A-Z][a-z]*$/.test(word) && !appWords.has(word);
      return plain && (!afterConnector || afterArticle) ? lower : word;
    })
    .join(' ');
}

function lowerFirstLetter(name: string): string {
  const [verb] = name.split(/\s/, 1);
  return /^[A-Z][a-z]*$/.test(verb)
    ? `${verb.charAt(0).toLowerCase()}${name.slice(1)}`
    : name;
}

function reason(text: string | undefined): string | undefined {
  const cleaned = text
    ?.replace(/^[❌⏳✅]\s*/u, '')
    .split('\n\nRetry suggestion:')[0]
    .trim();
  return cleaned || undefined;
}

const RAW_ID = /^[\w.-]*_[\w.-]*$/;

const ARTICLES = new Set(['a', 'an', 'the']);

const CONNECTORS = new Set([
  ...ARTICLES,
  'and',
  'as',
  'at',
  'by',
  'for',
  'from',
  'in',
  'into',
  'of',
  'on',
  'onto',
  'or',
  'to',
  'via',
  'with',
]);

const ACTION_VERBS = new Set(
  `add append approve archive ask assign attach book calculate call cancel
  change charge check classify clear close comment complete convert copy
  create delete disable download draft duplicate edit enable execute export
  extract fetch find follow forward generate get import insert invite list
  lock look lookup make mark merge move notify open parse pin post publish
  read refund remove rename reply request reschedule resolve retrieve retry
  run save schedule search send set share start stop submit subscribe
  summarize sync tag transcribe transfer translate unlock unsubscribe update
  upload upsert validate verify write`.split(/\s+/),
);

export const cardMeta = { join, failedTitle, reason };
