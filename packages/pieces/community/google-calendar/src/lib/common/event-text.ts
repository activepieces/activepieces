const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntity({ match, name }: { match: string; name: string }): string {
  const lower = name.toLowerCase();
  const code = lower.startsWith('#x')
    ? Number.parseInt(lower.slice(2), 16)
    : lower.startsWith('#')
      ? Number.parseInt(lower.slice(1), 10)
      : undefined;
  if (code === undefined) {
    return ENTITIES[lower] ?? match;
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
    .replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]+);/gi, (match: string, name: string) => decodeEntity({ match, name }))
    .replace(/\s+/g, ' ')
    .trim();
}

function includesText({
  text,
  searchTerm,
}: {
  text: string | undefined | null;
  searchTerm: string;
}): boolean {
  if (!text) {
    return false;
  }
  const term = searchTerm.toLowerCase();
  return (
    plain(text).toLowerCase().includes(term) ||
    text.toLowerCase().includes(term)
  );
}

export const eventText = { plain, includesText };
