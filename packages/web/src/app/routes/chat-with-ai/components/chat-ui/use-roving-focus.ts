import { KeyboardEvent, useRef } from 'react';

const NEXT_KEYS = ['ArrowDown', 'ArrowRight'];
const PREVIOUS_KEYS = ['ArrowUp', 'ArrowLeft'];

export function useRovingFocus({
  count,
  current,
  isDisabled,
  onMove,
}: RovingFocusOptions) {
  const items = useRef<(HTMLElement | null)[]>([]);
  const enabled = Array.from({ length: count }, (_, i) => i).filter(
    (i) => !isDisabled?.(i),
  );
  const tabStop = enabled.includes(current) ? current : enabled[0] ?? -1;

  function step(index: number, delta: number) {
    if (enabled.length === 0) return;
    const position = enabled.indexOf(index);
    const next =
      position === -1
        ? enabled[0]
        : enabled[(position + delta + enabled.length) % enabled.length];
    items.current[next]?.focus();
    onMove?.(next);
  }

  return {
    register: (index: number) => (el: HTMLElement | null) => {
      items.current[index] = el;
    },
    tabIndexFor: (index: number) => (index === tabStop ? 0 : -1),
    focus: (index = tabStop) => items.current[index]?.focus(),
    step,
    onArrowKey: (index: number, e: KeyboardEvent<HTMLElement>): boolean => {
      const delta = NEXT_KEYS.includes(e.key)
        ? 1
        : PREVIOUS_KEYS.includes(e.key)
        ? -1
        : 0;
      if (delta === 0) return false;
      e.preventDefault();
      step(index, delta);
      return true;
    },
  };
}

type RovingFocusOptions = {
  count: number;
  current: number;
  isDisabled?: (index: number) => boolean;
  onMove?: (index: number) => void;
};
