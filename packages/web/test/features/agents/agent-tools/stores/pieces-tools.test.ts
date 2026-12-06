import { FieldControlMode } from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));

import { piecesToolsUtils } from '@/features/agents/agent-tools/stores/pieces-tools';

describe('piecesToolsUtils.pruneRemovedFields', () => {
  it('drops saved fields the action no longer has, keeps the rest and auth', () => {
    const result = piecesToolsUtils.pruneRemovedFields({
      actionProps: { modelId: {}, temperature: {} },
      predefinedInputs: {
        auth: 'conn_1',
        fields: {
          model: { mode: FieldControlMode.CHOOSE_YOURSELF, value: undefined },
          modelId: { mode: FieldControlMode.LEAVE_EMPTY, value: undefined },
        },
      },
    });

    expect(result?.auth).toBe('conn_1');
    expect(Object.keys(result?.fields ?? {})).toEqual(['modelId']);
  });

  it('returns undefined when nothing was saved', () => {
    expect(
      piecesToolsUtils.pruneRemovedFields({ actionProps: {} }),
    ).toBeUndefined();
  });
});
