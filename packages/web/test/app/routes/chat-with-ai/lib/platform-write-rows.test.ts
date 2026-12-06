import { describe, expect, it, vi } from 'vitest';

import { platformWriteRows } from '@/app/routes/chat-with-ai/lib/platform-write-rows';

vi.mock('i18next', () => ({
  default: { language: 'en-US' },
  t: (key: string, vars: Record<string, unknown> = {}) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(vars[name])),
}));

const PROJECT = '/api/v1/projects/abc';
const rowsFor = (body: unknown) =>
  platformWriteRows.of({ method: 'POST', path: PROJECT, body });

describe('platformWriteRows.of', () => {
  it.each([
    ['DELETE', '/api-keys/k%0A%E2%80%AE1', [['Target', 'k1']]],
    [
      'DELETE',
      '/piece-sets/s1/projects/p1',
      [
        ['Piece set', 's1'],
        ['Project', 'p1'],
      ],
    ],
  ])(
    'names what %s %s touches, so the card is never empty',
    (method, path, rows) => {
      expect(platformWriteRows.of({ method, path: `/api/v1${path}` })).toEqual(
        rows,
      );
    },
  );

  it('keeps secrets and model title keys out of the rows', () => {
    const rows = platformWriteRows.of({
      method: 'POST',
      path: PROJECT,
      title: 'x',
      body: { displayName: 'A', auth: { key: 's' }, config: { token: 't' } },
    });
    expect(rows).toEqual([
      ['Target', 'abc'],
      ['Name', 'A'],
    ]);
  });

  it.each([
    ['maxConcurrentJobs', null, 'Unlimited'],
    ['name', 'a\u202Eb', 'ab'],
    ['pieces', { note: 'x'.repeat(200) }, `note: ${'x'.repeat(200)}`],
    [
      'entries',
      [
        { configId: 'c1', modelId: 'claude-opus' },
        { configId: 'c2', modelId: 'gpt-5' },
      ],
      'claude-opus (c1), gpt-5 (c2)',
    ],
    [
      'themeColors',
      { primary: { dark: '#111', light: '#eee' }, 'blue-link': '#00f' },
      'primary: (dark: #111, light: #eee), blue-link: #00f',
    ],
    [
      'pieceSelectorConfig',
      {
        tabs: [
          {
            id: 't1',
            kind: 'CUSTOM',
            title: 'Sales',
            icon: 'star',
            hidden: false,
          },
          { id: 't2', kind: 'BUILTIN', builtinTab: 'APPS', hidden: true },
          {
            id: 't3',
            kind: 'CUSTOM',
            title: 'Ops',
            hidden: false,
            pieceNames: ['slack', 'gmail'],
          },
        ],
      },
      'tabs: Sales (Custom, Icon: star, t1), APPS (Built-in, Hidden, t2), Ops (Custom, t3, slack, gmail)',
    ],
  ])('shows the real value of %s, never a placeholder', (key, value, shown) => {
    expect(rowsFor({ [key]: value })[1][1]).toBe(shown);
  });

  it.each(['__proto__', 'constructor', 'toString'])(
    'renders the body key %s as plain text',
    (key) => {
      const body = JSON.parse(`{"${key}": {"${key}": "x"}}`);
      const [label, value] = rowsFor(body)[1];
      expect(label).toBe(key);
      expect(value).toBe(`${key}: x`);
    },
  );
});
