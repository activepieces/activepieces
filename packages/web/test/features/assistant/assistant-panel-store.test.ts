// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import {
  useAssistantToggleSuppressed,
  useSuppressAssistantToggle,
} from '@/features/assistant/use-suppress-assistant-toggle';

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

  it('does not overwrite the saved desktop state from a phone', () => {
    useAssistantPanel.getState().setOpen(true);
    useAssistantPanel.getState().setOnPhone(true);
    expect(useAssistantPanel.getState().open).toBe(false);

    useAssistantPanel.getState().setOpen(true);
    useAssistantPanel.getState().setOpen(false);
    expect(useAssistantPanel.getState().open).toBe(false);
    expect(
      JSON.parse(localStorage.getItem('assistant-panel') ?? '{}').open,
    ).toBe(true);

    useAssistantPanel.getState().setOnPhone(false);
    expect(useAssistantPanel.getState().open).toBe(true);
  });
});

describe('useSuppressAssistantToggle', () => {
  it('hides the toggle while any page asks for it', () => {
    const { result, rerender } = renderHook(() =>
      useAssistantToggleSuppressed(),
    );
    const { unmount: unmountFirst } = renderHook(() =>
      useSuppressAssistantToggle(),
    );
    const { unmount: unmountSecond } = renderHook(() =>
      useSuppressAssistantToggle(),
    );
    expect(result.current).toBe(true);

    unmountFirst();
    rerender();
    expect(result.current).toBe(true);

    unmountSecond();
    rerender();
    expect(result.current).toBe(false);
  });
});

