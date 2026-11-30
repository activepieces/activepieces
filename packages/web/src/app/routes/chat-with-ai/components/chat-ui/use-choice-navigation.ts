import { KeyboardEvent, useRef } from 'react';

export function useChoiceNavigation({
  count,
  selectedIndex,
  isDisabled,
  onActivate,
  onSubmit,
}: ChoiceNavigationOptions): ChoiceNavigation {
  const itemRefs = useRef<(HTMLElement | null)[]>([]);

  const enabled = Array.from({ length: count }, (_, i) => i).filter(
    (i) => !isDisabled(i),
  );
  const tabStop = enabled.includes(selectedIndex)
    ? selectedIndex
    : enabled[0] ?? -1;

  function move({ index, delta }: { index: number; delta: number }) {
    if (enabled.length === 0) return;
    const position = enabled.indexOf(index);
    const next =
      enabled[(position + delta + enabled.length) % enabled.length] ?? index;
    onActivate(next);
    itemRefs.current[next]?.focus();
  }

  return {
    register: (index) => (el) => {
      itemRefs.current[index] = el;
    },
    tabIndexFor: (index) => (index === tabStop ? 0 : -1),
    focusCurrent: () => {
      if (tabStop < 0) return;
      if (tabStop !== selectedIndex) onActivate(tabStop);
      itemRefs.current[tabStop]?.focus();
    },
    focusFirst: () => itemRefs.current[0]?.focus(),
    onKeyDown: (index, e) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        move({ index, delta: 1 });
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        move({ index, delta: -1 });
      } else if (e.key === ' ') {
        e.preventDefault();
        onActivate(index);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onSubmit(index);
      }
    },
  };
}

type ChoiceNavigationOptions = {
  count: number;
  selectedIndex: number;
  isDisabled: (index: number) => boolean;
  onActivate: (index: number) => void;
  onSubmit: (index: number) => void;
};

type ChoiceNavigation = {
  register: (index: number) => (el: HTMLElement | null) => void;
  tabIndexFor: (index: number) => number;
  focusCurrent: () => void;
  focusFirst: () => void;
  onKeyDown: (index: number, e: KeyboardEvent<HTMLElement>) => void;
};
