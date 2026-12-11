import { t } from 'i18next';
import { Sparkles } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { Shortcut } from '@/components/custom/shortcut';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AssistantPanel } from '@/features/assistant/assistant-panel';
import {
  assistantPanelUtils,
  useAssistantPanel,
} from '@/features/assistant/assistant-panel-store';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import { cn } from '@/lib/utils';

export function AssistantColumn() {
  const open = useAssistantPanel((s) => s.open);
  const width = useAssistantPanel((s) => s.width);
  const columnRef = useRef<HTMLElement>(null);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  if (!open) return null;
  const shown = dragWidth ?? width;

  const widthAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const right = columnRef.current?.getBoundingClientRect().right;
    if (right === undefined) return width;
    return assistantPanelUtils.clampWidth(right - event.clientX);
  };

  const resizeByKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.shiftKey ? 48 : 16;
    useAssistantPanel
      .getState()
      .setWidth(width + (event.key === 'ArrowLeft' ? step : -step));
  };

  return (
    <aside
      ref={columnRef}
      id={ASSISTANT_COLUMN_ID}
      style={{ width: shown }}
      className="relative flex shrink-0 flex-col border-l border-gray-6 bg-panel"
    >
      <AssistantPanel />
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('Resize Assistant')}
        aria-valuemin={assistantPanelUtils.MIN_WIDTH}
        aria-valuemax={assistantPanelUtils.MAX_WIDTH}
        aria-valuenow={shown}
        tabIndex={0}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragWidth(width);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            setDragWidth(widthAt(event));
          }
        }}
        onPointerUp={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          useAssistantPanel.getState().setWidth(widthAt(event));
          setDragWidth(null);
        }}
        onLostPointerCapture={() => setDragWidth(null)}
        onKeyDown={resizeByKey}
        className="group/edge absolute inset-y-0 left-0 z-10 w-2 -translate-x-1 cursor-col-resize touch-none select-none focus-visible:outline-none"
      >
        <span
          className={cn(
            'absolute inset-y-0 left-1 w-0.5 bg-gray-8 transition-opacity duration-(--dur-micro) ease-(--ease-ap-out) group-hover/edge:opacity-100 group-focus-visible/edge:opacity-100',
            dragWidth === null ? 'opacity-0' : 'opacity-100',
          )}
        />
      </div>
    </aside>
  );
}

export function AssistantSheet() {
  const open = useAssistantPanel((s) => s.open);
  const setOpen = useAssistantPanel((s) => s.setOpen);
  useEffect(() => {
    useAssistantPanel.getState().setOpen(false);
  }, []);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="bottom"
        hideCloseButton
        className="top-2 gap-0 overflow-hidden rounded-t-xl border"
      >
        <SheetTitle className="sr-only">{t('Assistant')}</SheetTitle>
        <SheetDescription className="sr-only">
          {t('Ask or tell the Assistant to do something')}
        </SheetDescription>
        <AssistantPanel />
      </SheetContent>
    </Sheet>
  );
}

export function AssistantToggle() {
  const available = useAssistantAvailable();
  const open = useAssistantPanel((s) => s.open);
  const phone = windowSizeHooks.useIsPhone();
  if (!available || open || phone) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          aria-controls={ASSISTANT_COLUMN_ID}
          aria-expanded={false}
          onClick={() => useAssistantPanel.getState().setOpen(true)}
        >
          <Sparkles />
          {t('Assistant')}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <Shortcut variant="compact" shortcutKey="J" withCtrl />
      </TooltipContent>
    </Tooltip>
  );
}

export function AssistantFab() {
  const open = useAssistantPanel((s) => s.open);
  if (open) return null;
  return (
    <Button
      className="fixed right-4 bottom-[calc(var(--phone-tabs-height)+1rem)] z-30 shadow-over"
      onClick={() => useAssistantPanel.getState().setOpen(true)}
    >
      <Sparkles />
      {t('Assistant')}
    </Button>
  );
}

export function useAssistantShortcut(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'j') return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      event.preventDefault();
      useAssistantPanel.getState().toggle();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}

const ASSISTANT_COLUMN_ID = 'assistant-column';
