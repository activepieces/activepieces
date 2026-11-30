import { KeyboardEvent, useRef } from 'react';

export function useChoiceNavigation({
  ids,
  selectedIndex,
  isDisabled,
  onActivate,
  onSubmit,
}: ChoiceNavigationOptions): ChoiceNavigation {
  const itemRefs = useRef(new Map<string, HTMLElement>());
  const count = ids.length;
  const focusAt = (index: number) => {
    const id = ids[index];
    if (id !== undefined) itemRefs.current.get(id)?.focus();
  };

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
    focusAt(next);
  }

  return {
    register: (id) => (el) => {
      if (el) itemRefs.current.set(id, el);
      else itemRefs.current.delete(id);
    },
    tabIndexFor: (index) => (index === tabStop ? 0 : -1),
    focusCurrent: () => {
      if (tabStop < 0) return;
      if (tabStop !== selectedIndex) onActivate(tabStop);
      focusAt(tabStop);
    },
    focusFirst: () => focusAt(0),
    focusCurrentOrFirst: () => focusAt(Math.max(tabStop, 0)),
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
  ids: string[];
  selectedIndex: number;
  isDisabled: (index: number) => boolean;
  onActivate: (index: number) => void;
  onSubmit: (index: number) => void;
};

type ChoiceNavigation = {
  register: (id: string) => (el: HTMLElement | null) => void;
  tabIndexFor: (index: number) => number;
  focusCurrent: () => void;
  focusFirst: () => void;
  focusCurrentOrFirst: () => void;
  onKeyDown: (index: number, e: KeyboardEvent<HTMLElement>) => void;
};
