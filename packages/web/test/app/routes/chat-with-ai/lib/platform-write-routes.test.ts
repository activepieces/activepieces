import { describe, expect, it, vi } from 'vitest';

import { platformWriteRoutes } from '@/app/routes/chat-with-ai/lib/platform-write-routes';

vi.mock('i18next', () => ({
  default: { language: 'en-US' },
  t: (key: string) => key,
}));

function match(request: string, extra = {}) {
  const [method, path] = request.split(' ');
  return platformWriteRoutes.match({
    method,
    path: `/api/v1${path}`,
    ...extra,
  });
}

describe('platformWriteRoutes.match', () => {
  it.each([
    'POST /platforms/x|Update general settings|Save|General',
    'POST /platform-model-tiers/t1|Update tier|Update tier|AI Center',
    'DELETE /secret-managers/cache|Clear secret cache|Clear cache|Secret Managers',
    'DELETE /piece-sets/s1/projects/p1|Unassign piece set|Unassign|Pieces',
  ])('%s', (row) => {
    const [request, title, verb, page] = row.split('|');
    expect(match(request)).toMatchObject({
      title,
      label: verb,
      meta: `Platform Admin · ${page}`,
      destructive: request.startsWith('DELETE'),
    });
  });

  it('keeps the model title for the result, never for the approval card', () => {
    expect(
      match('POST /ai-tools/t1', {
        title: 'Turn off Web search',
        doneTitle: 'Web search is off',
      }),
    ).toMatchObject({
      title: 'Update capability',
      resultTitle: 'Turn off Web search',
      doneTitle: 'Web search is off',
    });
  });

  it('falls back to a plain card for an endpoint it does not know, and names the page', () => {
    expect(match('DELETE /users/u1')).toMatchObject({
      matched: false,
      destructive: true,
      title: 'Change a setting',
      label: 'Run',
      page: '/platform/users',
      meta: 'Platform Admin · Users',
    });
  });
});
