import { isNil } from '@activepieces/shared';
import { t } from 'i18next';
import { Ellipsis } from 'lucide-react';
import {
  ReactNode,
  RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const useHeaderSlot = create<{ slot: HTMLElement | null }>(() => ({
  slot: null,
}));

export function ShellHeaderContent({
  title,
  actions,
}: {
  title: string;
  actions?: ReactNode;
}) {
  const slot = useHeaderSlot((s) => s.slot);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const collapsed = useActionsCollapsed({
    slot,
    titleRef,
    actionsRef,
    enabled: !isNil(actions),
  });
  if (!slot) return null;
  return createPortal(
    <>
      <h1
        ref={titleRef}
        className={cn(
          'min-w-0 truncate text-base font-semibold text-gray-12',
          !collapsed && 'shrink-0',
        )}
      >
        {title}
      </h1>
      {actions &&
        (collapsed ? (
          <ActionsOverflow>{actions}</ActionsOverflow>
        ) : (
          <div
            ref={actionsRef}
            className="ml-auto flex shrink-0 items-center gap-2"
          >
            {actions}
          </div>
        ))}
    </>,
    slot,
  );
}

function ActionsOverflow({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative ml-auto shrink-0">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('More actions')}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Ellipsis />
      </Button>
      <div
        onClick={() => setOpen(false)}
        className={cn(
          'absolute top-full right-0 z-50 mt-1 flex min-w-48 flex-col items-stretch gap-2 rounded-xl border border-gray-6 bg-panel p-2 shadow-over [&>*]:w-full',
          !open && 'hidden',
        )}
      >
        {children}
      </div>
    </div>
  );
}

function useActionsCollapsed({
  slot,
  titleRef,
  actionsRef,
  enabled,
}: {
  slot: HTMLElement | null;
  titleRef: RefObject<HTMLHeadingElement | null>;
  actionsRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
}): boolean {
  const [collapsed, setCollapsed] = useState(false);
  const actionsWidth = useRef(0);

  useLayoutEffect(() => {
    if (!slot || !enabled) return;
    const check = () => {
      if (actionsRef.current) {
        actionsWidth.current = actionsRef.current.scrollWidth;
      }
      const needed =
        (titleRef.current?.scrollWidth ?? 0) +
        actionsWidth.current +
        ACTIONS_GAP;
      setCollapsed(slot.clientWidth < needed);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(slot);
    if (actionsRef.current) observer.observe(actionsRef.current);
    return () => observer.disconnect();
  }, [slot, enabled, collapsed, titleRef, actionsRef]);

  return enabled && collapsed;
}

const ACTIONS_GAP = 16;
