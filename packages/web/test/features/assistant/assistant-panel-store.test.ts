// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';

describe('useAssistantPanel', () => {
  it('toggles and remembers the open state', () => {
    useAssistantPanel.getState().setOpen(false);
    useAssistantPanel.getState().toggle();

    expect(useAssistantPanel.getState().open).toBe(true);
    expect(
      JSON.parse(localStorage.getItem('assistant-panel') ?? '{}').open,
    ).toBe(true);
  });

  it('keeps the width between 360 and 560 and remembers it', () => {
    useAssistantPanel.getState().setWidth(200);
    expect(useAssistantPanel.getState().width).toBe(360);

    useAssistantPanel.getState().setWidth(900);
    expect(useAssistantPanel.getState().width).toBe(560);

    useAssistantPanel.getState().setWidth(451.4);
    expect(useAssistantPanel.getState().width).toBe(451);
    expect(
      JSON.parse(localStorage.getItem('assistant-panel') ?? '{}').width,
    ).toBe(451);
  });
});
