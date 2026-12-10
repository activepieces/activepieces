import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MOTION } from '@/features/workspace/lib/chat-layout';

const css = readFileSync(
  resolve(__dirname, '../../../../src/styles.css'),
  'utf8',
);

function token(name: string): string | undefined {
  return css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
}

describe('motion tokens', () => {
  it('defines every DESIGN.md motion token once in styles.css', () => {
    expect(token('--dur-micro')).toBe('100ms');
    expect(token('--dur-fast')).toBe('150ms');
    expect(token('--dur-base')).toBe('200ms');
    expect(token('--dur-move')).toBe('300ms');
    expect(token('--ease-ap-out')).toBe(MOTION.easeOutCss);
    expect(token('--ease-ap-in-out')).toBe('cubic-bezier(0.77, 0, 0.175, 1)');
    expect(token('--ease-drawer')).toBe(MOTION.easeDrawerCss);
  });

  it('keeps the motion-lib seconds equal to the CSS tokens', () => {
    expect(`${Math.round(MOTION.micro * 1000)}ms`).toBe(token('--dur-micro'));
    expect(`${Math.round(MOTION.fast * 1000)}ms`).toBe(token('--dur-fast'));
    expect(`${Math.round(MOTION.base * 1000)}ms`).toBe(token('--dur-base'));
    expect(`${Math.round(MOTION.move * 1000)}ms`).toBe(token('--dur-move'));
  });
});
