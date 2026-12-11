import { t } from 'i18next';
import { Sparkles } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { Shortcut } from '@/components/custom/shortcut';
import { useEmbedding } from '@/components/providers/embed-provider';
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
import { useAssistantToggleSuppressed } from '@/features/assistant/use-suppress-assistant-toggle';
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
          event.currentTarget.focus();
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
            'absolute inset-y-0 left-1 w-0.5 bg-gray-8 transition-opacity group-focus-visible/edge:w-1 group-focus-visible/edge:bg-accent-9 duration-(--dur-micro) ease-(--ease-ap-out) group-hover/edge:opacity-100 group-focus-visible/edge:opacity-100',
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

export function AssistantToggle({
  iconOnly = false,
}: {
  iconOnly?: boolean;
}) {
  const available = useAssistantAvailable();
  const suppressed = useAssistantToggleSuppressed();
  const open = useAssistantPanel((s) => s.open);
  const phone = windowSizeHooks.useIsPhone();
  if (!available || suppressed || open || phone) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={iconOnly ? 'ghost' : 'outline'}
          size={iconOnly ? 'icon-sm' : 'sm'}
          className="shrink-0 @max-3xl/header:size-8 @max-3xl/header:px-0"
          aria-label={t('Assistant')}
          aria-controls={ASSISTANT_COLUMN_ID}
          aria-expanded={false}
          onClick={() => useAssistantPanel.getState().setOpen(true)}
        >
          <Sparkles />
          {!iconOnly && (
            <span className="@max-3xl/header:hidden">{t('Assistant')}</span>
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <Shortcut variant="compact" shortcutKey="J" withCtrl />
      </TooltipContent>
    </Tooltip>
  );
}

export function AssistantIconToggle() {
  const available = useAssistantAvailable();
  const embedded = useEmbedding().embedState.isEmbedded;
  const open = useAssistantPanel((s) => s.open);
  const phone = windowSizeHooks.useIsPhone();
  if (!available || embedded || phone) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={open ? t('Hide Assistant') : t('Assistant')}
          aria-pressed={open}
          className={cn('shrink-0', open && 'bg-gray-4')}
          onClick={() => useAssistantPanel.getState().toggle()}
        >
          <Sparkles />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="flex items-center gap-2">
        {t('Assistant')}
        <Shortcut variant="compact" shortcutKey="J" withCtrl />
      </TooltipContent>
    </Tooltip>
  );
}

export function useAssistantShortcut(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'j') return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (shortcutBlocked(event.target)) return;
      event.preventDefault();
      useAssistantPanel.getState().toggle();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}

function shortcutBlocked(target: EventTarget | null): boolean {
  if (target instanceof Element && target.closest(CODE_EDITOR_SELECTOR)) {
    return true;
  }
  return document.querySelector(OPEN_MODAL_SELECTOR) !== null;
}

const ASSISTANT_COLUMN_ID = 'assistant-column';
const CODE_EDITOR_SELECTOR = '.monaco-editor, .cm-editor';
const OPEN_MODAL_SELECTOR =
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
