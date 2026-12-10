import { describe, expect, it, vi } from 'vitest';

import { skippedLabelOf } from '@/app/routes/chat-with-ai/lib/skipped-label';
import { AnyToolPart } from '@/features/chat/lib/chat-types';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace('{name}', values?.name ?? ''),
}));

function toolPart({
  name,
  state,
  input,
}: {
  name: string;
  state: string;
  input?: Record<string, unknown>;
}): AnyToolPart {
  return { type: `tool-${name}`, state, input } as unknown as AnyToolPart;
}

describe('skippedLabelOf', () => {
  it('names the connector for a reconnect card', () => {
    const part = toolPart({
      name: 'ap_show_mcp_reconnect',
      state: 'input-available',
      input: { displayName: 'HubSpot' },
    });

    expect(skippedLabelOf(part)).toBe('Skipped reconnecting HubSpot');
  });

  it('does not read the input of a card that is still streaming', () => {
    const part = toolPart({
      name: 'ap_show_mcp_reconnect',
      state: 'input-streaming',
    });

    expect(skippedLabelOf(part)).toBe('Skipped');
  });
});
