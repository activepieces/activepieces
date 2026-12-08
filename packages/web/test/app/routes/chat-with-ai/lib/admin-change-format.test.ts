import { AdminChangeSummary } from '@activepieces/core-utils';
import { describe, expect, it, vi } from 'vitest';

import { adminChangeFormat } from '@/app/routes/chat-with-ai/lib/admin-change-format';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace(/\{(\w+)\}/g, (_match, name: string) => values?.[name] ?? ''),
}));

describe('adminChangeFormat.skipped', () => {
  it('names a skipped admin change by its headline, not as a run', () => {
    const summary = {
      headline: { key: 'Revoke API key {name}', params: { name: 'Zapier' } },
    } as unknown as AdminChangeSummary;

    expect(adminChangeFormat.skipped(summary)).toBe(
      'Skipped: Revoke API key Zapier',
    );
  });
});
