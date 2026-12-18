/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { useElementSize } from '@/hooks/use-element-size';

let report: (size: { width: number; height: number }) => void = () => {};

beforeAll(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        report = (contentRect) =>
          callback(
            [{ contentRect } as ResizeObserverEntry],
            this as unknown as ResizeObserver,
          );
      }
      observe() {}
      disconnect() {}
    },
  );
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderSize() {
  const ref = { current: document.createElement('div') };
  return renderHook(() => useElementSize(ref));
}

describe('useElementSize', () => {
  it('reports the first measurement right away', () => {
    const { result } = renderSize();
    act(() => report({ width: 449, height: 593 }));
    expect(result.current).toEqual({ width: 449, height: 593 });
  });

  it('keeps up while the element keeps resizing', () => {
    const { result } = renderSize();
    act(() => report({ width: 100, height: 100 }));
    for (let height = 110; height <= 400; height += 10) {
      act(() => {
        report({ width: 100, height });
        vi.advanceTimersByTime(20);
      });
    }
    expect(result.current.height).toBeGreaterThan(200);
    act(() => vi.advanceTimersByTime(200));
    expect(result.current).toEqual({ width: 100, height: 400 });
  });
});
