import {
  PersistedAgentMessage,
  PersistedAgentPartType,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { chatUtils } from '@/features/chat/lib/chat-utils';

describe('extractBatchProgressFromHistory', () => {
  it('restores the saved progress of a batch that never finished', () => {
    const batches = chatUtils.extractBatchProgressFromHistory([
      message([
        {
          type: PersistedAgentPartType.BATCH_PROGRESS,
          toolCallId: 'b1',
          data: { ...progress, completed: 22, succeeded: 22, done: false },
        },
      ]),
    ]);
    expect(batches['b1']?.completed).toBe(22);
  });

  it('skips finished batches and parts saved without a tool call id', () => {
    const batches = chatUtils.extractBatchProgressFromHistory([
      message([
        {
          type: PersistedAgentPartType.BATCH_PROGRESS,
          toolCallId: 'done',
          data: { ...progress, done: true },
        },
        {
          type: PersistedAgentPartType.BATCH_PROGRESS,
          data: { ...progress, done: false },
        },
      ]),
    ]);
    expect(batches).toEqual({});
  });
});

const progress = {
  label: 'Create contacts',
  total: 40,
  completed: 0,
  succeeded: 0,
  failed: 0,
  results: [],
};

function message(parts: PersistedAgentMessage['parts']): PersistedAgentMessage {
  return { role: 'assistant', parts } as PersistedAgentMessage;
}
