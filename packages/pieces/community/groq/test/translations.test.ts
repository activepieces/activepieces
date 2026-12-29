import { describe, expect, it } from 'vitest';
import translations from '../src/i18n/translation.json';
import { groq } from '../src/index';

function visibleTexts(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(visibleTexts);
  }
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    TEXT_KEYS.includes(key) && typeof child === 'string' ? [child] : visibleTexts(child)
  );
}

const TEXT_KEYS = ['displayName', 'description', 'label', 'placeholder'];

describe('English translation keys', () => {
  it.each(Object.values(groq.actions()).filter(({ name }) => name !== 'custom_api_call'))('$name has every text', (action) => {
    const { displayName, description, props, outputSchema } = action;
    const missing = visibleTexts({ displayName, description, props, outputSchema }).filter((text) => !(text in translations));
    expect(missing).toEqual([]);
  });
});
