import {
  PieceSelectionMode,
  PieceSet,
  RequiredActionsMode,
} from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ api: {} }));
vi.mock('@/features/piece-sets', () => ({ pieceSetsApi: {} }));
vi.mock('@/hooks/platform-hooks', () => ({ platformHooks: {} }));

import { piecesV5Utils } from '@/app/routes/platform/setup/pieces/pieces-v5-api';

const pieceSet = ({
  id,
  mode,
  exceptions,
  generatedForProjectId = null,
}: {
  id: string;
  mode: PieceSelectionMode;
  exceptions: string[];
  generatedForProjectId?: string | null;
}): PieceSet => ({
  id,
  created: '2026-01-01T00:00:00.000Z',
  updated: '2026-01-01T00:00:00.000Z',
  platformId: 'platform-1',
  name: id,
  key: null,
  isDefault: false,
  generatedForProjectId,
  config: {
    pieces: { mode, exceptions },
    selectedActions: {},
    selectedTriggers: {},
    requiredActions: { mode: RequiredActionsMode.ANY, actions: {} },
  },
});

const SLACK = '@activepieces/piece-slack';

describe('piecesV5Utils.setsIncludingPiece', () => {
  it('counts include-all sets unless the piece is an exception', () => {
    const open = pieceSet({
      id: 'open',
      mode: PieceSelectionMode.INCLUDE_ALL,
      exceptions: [],
    });
    const blocked = pieceSet({
      id: 'blocked',
      mode: PieceSelectionMode.INCLUDE_ALL,
      exceptions: [SLACK],
    });

    expect(
      piecesV5Utils
        .setsIncludingPiece({ sets: [open, blocked], pieceName: SLACK })
        .map((set) => set.id),
    ).toEqual(['open']);
  });

  it('counts exclude-all sets only when the piece is listed', () => {
    const listed = pieceSet({
      id: 'listed',
      mode: PieceSelectionMode.EXCLUDE_ALL,
      exceptions: [SLACK],
    });
    const empty = pieceSet({
      id: 'empty',
      mode: PieceSelectionMode.EXCLUDE_ALL,
      exceptions: [],
    });

    expect(
      piecesV5Utils
        .setsIncludingPiece({ sets: [listed, empty], pieceName: SLACK })
        .map((set) => set.id),
    ).toEqual(['listed']);
  });
});

describe('piecesV5Utils.splitSets', () => {
  it('separates sets generated for a single project from shared sets', () => {
    const shared = pieceSet({
      id: 'shared',
      mode: PieceSelectionMode.INCLUDE_ALL,
      exceptions: [],
    });
    const generated = pieceSet({
      id: 'generated',
      mode: PieceSelectionMode.EXCLUDE_ALL,
      exceptions: [SLACK],
      generatedForProjectId: 'project-1',
    });

    const result = piecesV5Utils.splitSets([generated, shared]);

    expect(result.shared.map((set) => set.id)).toEqual(['shared']);
    expect(result.projectSpecific.map((set) => set.id)).toEqual(['generated']);
  });

  it('marks only sets with no generating project as shared', () => {
    expect(
      piecesV5Utils.isSharedSet(
        pieceSet({
          id: 'generated',
          mode: PieceSelectionMode.INCLUDE_ALL,
          exceptions: [],
          generatedForProjectId: 'project-1',
        }),
      ),
    ).toBe(false);
  });
});
