import { readFileSync } from 'fs';
import path from 'path';

import { describe, expect, it } from 'vitest';

const english: Record<string, string> = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../../public/locales/en/translation.json'),
    'utf-8',
  ),
);
const arabic: Record<string, string> = JSON.parse(
  readFileSync(
    path.resolve(__dirname, '../../public/locales/ar/translation.json'),
    'utf-8',
  ),
);

function placeholderSignature(value: string): string {
  const found: string[] = [];
  let i = 0;
  while (i < value.length) {
    if (value[i] === '{') {
      let depth = 1;
      let j = i + 1;
      while (j < value.length && depth > 0) {
        if (value[j] === '{') depth += 1;
        if (value[j] === '}') depth -= 1;
        j += 1;
      }
      const block = value.slice(i, j);
      const match = block.match(
        /^\{([^{},]+)(?:,\s*(plural|select|number|date|time))?/,
      );
      found.push(match ? `${match[1]}:${match[2] ?? 'var'}` : block);
      i = j;
      continue;
    }
    i += 1;
  }
  return found.sort().join('|');
}

describe('Arabic locale', () => {
  it('matches every English key', () => {
    expect(Object.keys(arabic).sort()).toEqual(Object.keys(english).sort());
  });

  it('keeps ICU placeholders from the English source', () => {
    for (const key of Object.keys(english)) {
      expect(placeholderSignature(arabic[key] ?? ''), key).toBe(
        placeholderSignature(english[key]),
      );
    }
  });
});
