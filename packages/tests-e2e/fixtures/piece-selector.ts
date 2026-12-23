import { expect } from '@playwright/test';
import { e2eApi } from './api';
import { test as base } from './index';

export const test = base.extend<{ pieceSelector: PieceSelectorState; emptyPieceSet: { id: string; name: string } }>({
  pieceSelector: async ({ request, session }, use) => {
    const project = await e2eApi.callApi<{ platformId: string }>({ request, session, method: 'GET', path: `/api/v1/projects/${session.projectId}` });
    const path = `/api/v1/platforms/${project.platformId}`;
    const read = () => e2eApi.callApi<Platform>({ request, session, method: 'GET', path });
    const before = await read();
    expect(before.plan.managePiecesEnabled, 'The E2E license plan has no managePiecesEnabled, so the platform cannot save its piece selector').toBe(true);

    await use({ before, read });

    const restored = { pinnedPieces: before.pinnedPieces, pieceSelectorConfig: before.pieceSelectorConfig };
    await e2eApi.callApi({ request, session, method: 'POST', path, data: restored });
    expect(await read(), 'The teardown did not restore the piece selector').toMatchObject(restored);
  },

  emptyPieceSet: async ({ request, session, cleanup }, use) => {
    const pieceSet = await e2eApi.callApi<{ id: string; name: string }>({
      request,
      session,
      method: 'POST',
      path: '/api/v1/piece-sets',
      data: { name: e2eApi.uniqueName('piece set'), pieces: { mode: 'exclude_all', exceptions: [] } },
    });
    cleanup.track({ resource: 'piece-sets', id: pieceSet.id });
    await use(pieceSet);
  },
});

export { expect } from '@playwright/test';

type SelectorTab = {
  kind: string;
  title?: string;
  hidden: boolean;
  pieceNames?: string[];
  sections?: { id: string; title: string; pieceNames: string[] }[];
};

type Platform = {
  pinnedPieces: string[];
  pieceSelectorConfig: { tabs: SelectorTab[] } | null;
  plan: { managePiecesEnabled: boolean };
};

type PieceSelectorState = { before: Platform; read: () => Promise<Platform> };
