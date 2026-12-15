function latinLetterEntities(): Record<string, string> {
  const accents: Record<string, string> = {
    grave: '\u0300',
    acute: '\u0301',
    circ: '\u0302',
    tilde: '\u0303',
    uml: '\u0308',
    ring: '\u030a',
    cedil: '\u0327',
  };
  const letters = ['a', 'e', 'i', 'o', 'u', 'y', 'n', 'c'];
  const entries = letters.flatMap((letter) =>
    Object.entries(accents).flatMap(([accent, mark]) =>
      [letter, letter.toUpperCase()].map((variant): [string, string] => [
        `${variant}${accent}`,
        `${variant}${mark}`.normalize('NFC'),
      ])
    )
  );
  const composed = entries.filter(([, value]) => value.length === 1);
  return {
    ...Object.fromEntries(composed),
    aelig: '\u00e6',
    AElig: '\u00c6',
    oslash: '\u00f8',
    Oslash: '\u00d8',
    eth: '\u00f0',
    ETH: '\u00d0',
    thorn: '\u00fe',
    THORN: '\u00de',
  };
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '\u2019',
  lsquo: '\u2018',
  ldquo: '\u201c',
  rdquo: '\u201d',
  sbquo: '\u201a',
  bdquo: '\u201e',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  bull: '\u2022',
  middot: '\u00b7',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
  deg: '\u00b0',
  euro: '\u20ac',
  pound: '\u00a3',
  yen: '\u00a5',
  cent: '\u00a2',
  sect: '\u00a7',
  para: '\u00b6',
  laquo: '\u00ab',
  raquo: '\u00bb',
  iexcl: '\u00a1',
  iquest: '\u00bf',
  times: '\u00d7',
  divide: '\u00f7',
  szlig: '\u00df',
  ...latinLetterEntities(),
};

function decodeEntity({ match, name }: { match: string; name: string }): string {
  const lower = name.toLowerCase();
  const code = lower.startsWith('#x')
    ? Number.parseInt(lower.slice(2), 16)
    : lower.startsWith('#')
      ? Number.parseInt(lower.slice(1), 10)
      : undefined;
  if (code === undefined) {
    if (Object.hasOwn(ENTITIES, name)) {
      return ENTITIES[name];
    }
    return Object.hasOwn(ENTITIES, lower) ? ENTITIES[lower] : match;
  }
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
    return match;
  }
  return String.fromCodePoint(code);
}

function plain(text: string | undefined | null): string {
  if (!text) {
    return '';
  }
  return text
    .replace(/<\s*\/?\s*(br|hr|p|div|li|ul|ol|dl|dd|dt|h[1-6]|tr|td|th|table|blockquote|pre)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]+);/gi, (match: string, name: string) => decodeEntity({ match, name }))
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTerm(searchTerm: string | undefined | null): string {
  return (searchTerm ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function includesText({
  text,
  searchTerm,
}: {
  text: string | undefined | null;
  searchTerm: string;
}): boolean {
  const term = normalizeTerm(searchTerm);
  if (!text || term === '') {
    return false;
  }
  if (plain(text).toLowerCase().includes(term)) {
    return true;
  }
  return /[<>&]/.test(term) && text.normalize('NFC').toLowerCase().includes(term);
}

function fieldIncludes({ value, searchTerm }: { value: string | undefined | null; searchTerm: string }): boolean {
  const term = normalizeTerm(searchTerm);
  if (!value || term === '') {
    return false;
  }
  return normalizeTerm(value).includes(term);
}

export const eventText = { plain, includesText, normalizeTerm, fieldIncludes };
