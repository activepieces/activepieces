import { isObject } from '@activepieces/core-utils';
import { t } from 'i18next';
import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useLocation, useMatches, useNavigate } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { ChatDropZoneProvider } from '@/features/chat/lib/chat-drop-zone';
import { chatScrollAnchor } from '@/features/chat/lib/chat-scroll-anchor';
import {
  ChatWidth,
  FloatRect,
  chatLayoutUtils,
} from '@/features/workspace/lib/chat-layout';
import {
  ChatPanelSide,
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { useRailOpen } from '@/features/workspace/lib/rail-collapsed';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { useShellHandle } from '@/lib/shell-handle';
import { cn } from '@/lib/utils';

import { FollowAlongController } from './follow-along-controller';
import { FloatDrag, floatMove } from './use-float-move';
import { useKeyboardInset } from './use-keyboard-inset';
import { useSheetSwipe } from './use-sheet-swipe';

const loadChatChrome = () =>
  import('./chat-chrome').then((m) => ({ default: m.ChatChrome }));
const ChatChrome = lazyWithRetry(loadChatChrome, 'chat-chrome');

function useCardWidth(): number {
  const railOpen = useRailOpen();
  const viewportWidth = windowSizeHooks.useViewportWidth();
  const builder = useShellHandle().shell === 'builder';
  return chatLayoutUtils.cardInnerWidth({
    viewportWidth,
    railOpen,
    chrome: builder ? BUILDER_CARD_CHROME : undefined,
  });
}

function useOverlay(full: boolean): boolean {
  const cardWidth = useCardWidth();
  return (
    useShellHandle().shell === 'builder' &&
    !full &&
    chatLayoutUtils.overlaysPage({ cardWidth })
  );
}

export function useShownChatWidth(): ChatWidth {
  const chatWidth = useChatWidth();
  const overlay = useOverlay(chatWidth === 'full');
  return chatWidth === 'right' && overlay ? 'left' : chatWidth;
}

function useDockWidth(dragWidth: number | null = null): number {
  const savedWidth = useChatPanel((s) => s.dockWidth);
  const cardWidth = useCardWidth();
  return chatLayoutUtils.shownDockWidth({
    savedWidth: dragWidth ?? savedWidth,
    cardWidth,
  });
}

export function useCanFloat(): boolean {
  const canFloat = useSyncExternalStore(
    windowSizeHooks.subscribe,
    chatLayoutUtils.canFloatNow,
  );
  const embedded = useEmbedding().embedState.isEmbedded;
  return !embedded && canFloat;
}

function useFloatingSaved(): boolean {
  const floating = useChatPanel((s) => s.floating);
  return useCanFloat() && floating;
}

export function useChatWidth(): ChatWidth {
  const fullPage = useShellHandle().chat === 'full';
  const chatOn = useChatOn();
  const sheetOpen = useLocation().hash === chatPanelUtils.SHEET_HASH;
  const docked = useChatPanel((s) => s.open);
  const mode = useChatPanel((s) => s.mode);
  const floating = useFloatingSaved();
  const phone = windowSizeHooks.useIsPhone();
  return chatLayoutUtils.widthFor({
    fullPage,
    open: chatOn && (phone ? sheetOpen : docked),
    mode,
    phone,
    floating,
  });
}

export function useActiveConversationId(): string | null {
  const fullPage = useShellHandle().chat === 'full';
  const urlId =
    useMatches().findLast((m) => m.params.conversationId !== undefined)?.params
      .conversationId ?? null;
  const storeId = useChatPanel((s) => s.conversationId);
  return fullPage ? urlId : storeId;
}

export function useChatSheet() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const show = useCallback(
    () =>
      navigate(`${pathname}${search}${chatPanelUtils.SHEET_HASH}`, {
        state: { ...stateObject(state), [chatPanelUtils.SHEET_STATE]: true },
      }),
    [navigate, pathname, search, state],
  );
  const hide = useCallback(() => {
    if (chatPanelUtils.isSheetEntry(state)) {
      navigate(-1);
      return;
    }
    navigate(`${pathname}${search}`, { replace: true, state });
  }, [navigate, pathname, search, state]);
  return { show, hide };
}

export function ChatPanel({
  pageRootRef,
}: {
  pageRootRef?: React.RefObject<HTMLElement | null>;
}) {
  const chatWidth = useChatWidth();
  const mode = useChatPanel((s) => s.mode);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLButtonElement>(null);
  const sheet = useChatSheet();
  const full = chatWidth === 'full';
  const visible = chatWidth !== 'closed';
  const sheetOpen = chatWidth === 'sheet';
  const phone = windowSizeHooks.useIsPhone() && !full;
  const width = useDockWidth(dragWidth);
  const cardWidth = useCardWidth();
  const overlay = useOverlay(full);
  const side = full || overlay ? 'left' : mode;
  const dropZone = useCallback(
    () => (full ? pageRootRef?.current : null) ?? panelRef.current,
    [full, pageRootRef],
  );
  const floatingSaved = useFloatingSaved();
  const move = floatMove.useFloatMove({
    panelRef,
    chatWidth,
    canFloat: useCanFloat(),
  });
  const floatAnchor = useChatPanel((s) => s.floatAnchor);
  const floatSize = useChatPanel((s) => s.floatSize);
  const drag = move.drag;
  const floating =
    drag !== null ||
    chatWidth === 'floating' ||
    (chatWidth === 'closed' && floatingSaved);
  const bounds = floatMove.useFloatBounds({ panelRef, enabled: floating });
  const floatRect =
    drag?.rect ??
    (bounds &&
      chatLayoutUtils.floatRectFor({
        anchor: floatAnchor,
        size: floatSize,
        bounds,
      }));
  const layoutKey = chatWidth;
  const committedLayout = useRef(layoutKey);

  if (committedLayout.current !== layoutKey && pendingCapture !== layoutKey) {
    pendingCapture = layoutKey;
    chatScrollAnchor.capture();
  }

  useLayoutEffect(() => {
    if (committedLayout.current === layoutKey) return;
    committedLayout.current = layoutKey;
    pendingCapture = null;
    chatScrollAnchor.restore();
  }, [layoutKey]);

  if (visible && !mounted) {
    setMounted(true);
  }

  useEffect(() => {
    if (mounted) return;
    const prewarm = setTimeout(() => {
      loadChatChrome().catch(() => undefined);
    }, PREWARM_MS);
    return () => clearTimeout(prewarm);
  }, [mounted]);

  useChatKeys({ chatWidth, sheet });

  useEffect(() => {
    if (!mounted) return;
    useChatPanel.getState().setPanelMounted(true);
    return () => useChatPanel.getState().setPanelMounted(false);
  }, [mounted]);

  useComposerFocus({ panelRef, visible });

  const widthAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const card = panelRef.current?.parentElement?.getBoundingClientRect();
    if (!card) return width;
    return chatLayoutUtils.shownDockWidth({
      savedWidth:
        side === 'left'
          ? event.clientX - card.left
          : card.right - event.clientX,
      cardWidth,
    });
  };

  const resizeByKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const step = event.shiftKey ? 48 : 16;
    const grows = (event.key === 'ArrowRight') === (side === 'left');
    useChatPanel.getState().setDockWidth(
      chatLayoutUtils.shownDockWidth({
        savedWidth: width + (grows ? step : -step),
        cardWidth,
      }),
    );
  };

  const swipe = useSheetSwipe({
    enabled: phone && sheetOpen,
    panelRef,
    scrimRef,
    onDismiss: sheet.hide,
  });

  const keyboardInset = useKeyboardInset(phone && sheetOpen);
  return (
    <>
      {phone && (
        <button
          type="button"
          ref={scrimRef}
          tabIndex={-1}
          aria-label={t('Close chat')}
          aria-hidden={!sheetOpen || undefined}
          onClick={sheet.hide}
          className={cn(
            'fixed inset-0 z-40 cursor-default bg-scrim transition-opacity motion-reduce:duration-(--dur-fast)',
            sheetOpen
              ? 'duration-(--dur-sheet) ease-(--ease-ap-move)'
              : 'pointer-events-none opacity-0 duration-(--dur-base) ease-(--ease-ap-move)',
          )}
        />
      )}
      <ChatAnnouncer />
      <aside
        ref={panelRef}
        id={chatLayoutUtils.PANEL_ID}
        aria-label={t('Chat')}
        role={phone && sheetOpen ? 'dialog' : undefined}
        aria-modal={phone && sheetOpen ? true : undefined}
        inert={!visible}
        onPointerDown={phone ? swipe.onPointerDown : move.onPointerDown}
        onPointerMove={move.onPointerMove}
        onPointerUp={move.onPointerUp}
        onLostPointerCapture={move.onLostPointerCapture}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget) move.endSettle();
        }}
        style={
          phone
            ? { bottom: keyboardInset }
            : floating
            ? floatStyle(floatRect)
            : { width: full ? '100%' : visible ? width : 0 }
        }
        className={cn(
          phone
            ? [
                'fixed inset-x-0 top-2 bottom-0 z-40 flex flex-col overflow-hidden rounded-t-xl border bg-gray-1 shadow-over transition-[translate,opacity,visibility] motion-reduce:transition-[opacity,visibility] motion-reduce:duration-(--dur-fast)',
                sheetOpen
                  ? 'transition-[translate,opacity] duration-(--dur-sheet) ease-(--ease-ap-move) motion-reduce:transition-opacity'
                  : 'invisible translate-y-full duration-(--dur-base) ease-(--ease-ap-move) motion-reduce:translate-y-0 motion-reduce:opacity-0',
              ]
            : floating
            ? [
                'group/float absolute top-0 left-0 z-50 flex flex-col rounded-xl border bg-gray-1 shadow-over [view-transition-name:ap-chat]',
                (!visible || !floatRect) && 'invisible',
                drag?.side && 'opacity-85',
                move.settle && [
                  'transition-[transform,width,height] ease-out motion-reduce:transition-none',
                  move.settle === 'magnet' ? 'duration-160' : 'duration-200',
                ],
              ]
            : [
                'relative flex shrink-0 flex-col overflow-hidden bg-gray-1 [view-transition-name:ap-chat]',
                side === 'right' && 'order-last',
                visible && !full && (side === 'left' ? 'border-r' : 'border-l'),
                overlay && 'absolute inset-y-0 z-50 shadow-lg',
                overlay && (side === 'left' ? 'left-0' : 'right-0'),
              ],
        )}
      >
        <ChatRouterBinding />
        <FollowAlongController chatVisible={visible} />
        <div
          style={
            phone
              ? undefined
              : { width: full || floating ? '100%' : `${width}px` }
          }
          className={cn(
            '@container/chat flex flex-col',
            phone
              ? 'min-h-0 flex-1'
              : floating
              ? 'absolute inset-0 overflow-hidden rounded-[11px]'
              : ['absolute inset-y-0', side === 'left' ? 'left-0' : 'right-0'],
          )}
        >
          {mounted && (
            <Suspense fallback={null}>
              <ChatDropZoneProvider value={dropZone}>
                <ChatChrome />
              </ChatDropZoneProvider>
            </Suspense>
          )}
        </div>
        {visible && floating && (
          <FloatResizeHandles corner={floatAnchor?.corner ?? 'bottom-right'} />
        )}
        {visible && !full && !phone && !floating && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t('Resize chat')}
            aria-valuemin={chatLayoutUtils.DOCK_MIN_WIDTH}
            aria-valuemax={chatLayoutUtils.DOCK_MAX_WIDTH}
            aria-valuenow={width}
            tabIndex={0}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              cancelOnEscape(event);
              setDragWidth(width);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                setDragWidth(widthAt(event));
              }
            }}
            onPointerUp={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId))
                return;
              useChatPanel.getState().setDockWidth(widthAt(event));
              setDragWidth(null);
            }}
            onLostPointerCapture={() => setDragWidth(null)}
            onKeyDown={resizeByKey}
            onDoubleClick={() =>
              useChatPanel
                .getState()
                .setDockWidth(chatLayoutUtils.DOCK_DEFAULT_WIDTH)
            }
            className={cn(
              'group/edge absolute inset-y-0 z-10 w-2 cursor-col-resize touch-none select-none focus-visible:outline-none',
              side === 'left' ? 'right-0' : 'left-0',
            )}
          >
            <span
              className={cn(
                'absolute inset-y-0 w-0.5 bg-gray-8 transition-opacity duration-(--dur-micro) ease-[ease] group-hover/edge:opacity-100 group-focus-visible/edge:opacity-100',
                side === 'left' ? 'right-0' : 'left-0',
                dragWidth === null ? 'opacity-0' : 'opacity-100',
              )}
            />
          </div>
        )}
      </aside>
      {drag?.undocking && !overlay && (
        <div
          aria-hidden
          style={{ width }}
          className={cn(
            'shrink-0 bg-gray-1',
            side === 'right' ? 'order-last border-l' : 'border-r',
          )}
        />
      )}
      {drag?.kind === 'move' && bounds && (
        <DockPreview drag={drag} bounds={bounds} />
      )}
    </>
  );
}

function DockPreview({
  drag,
  bounds,
}: {
  drag: FloatDrag;
  bounds: { width: number; height: number };
}) {
  const savedWidth = useChatPanel((s) => s.dockWidth);
  const builder = useShellHandle().shell === 'builder';
  const viewportWidth = windowSizeHooks.useViewportWidth();
  const width = chatLayoutUtils.shownDockWidth({
    savedWidth,
    cardWidth: chatLayoutUtils.cardInnerWidth({
      viewportWidth,
      railOpen: false,
      chrome: builder ? BUILDER_CARD_CHROME : undefined,
    }),
  });
  const above = drag.rect.y;
  const below = bounds.height - drag.rect.y - drag.rect.h;
  const labelY =
    Math.max(above, below) < PREVIEW_LABEL_SPACE
      ? bounds.height / 2
      : above > below
      ? above / 2
      : bounds.height - below / 2;
  return DOCK_SIDES.map((side) => {
    const shown = drag.side === side;
    const fade = cn(
      'pointer-events-none absolute transition-opacity ease-out motion-reduce:duration-75',
      shown ? 'opacity-100 duration-120' : 'opacity-0 duration-100',
    );
    return (
      <Fragment key={side}>
        <div
          aria-hidden
          data-dock-preview={side}
          style={{ width }}
          className={cn(
            fade,
            'inset-y-0 z-40 border border-accent-8 bg-accent-3',
            side === 'left' ? 'left-0' : 'right-0',
          )}
        />
        <span
          aria-hidden
          data-dock-preview-label={side}
          style={{
            top: labelY,
            left: side === 'left' ? width / 2 : bounds.width - width / 2,
          }}
          className={cn(
            fade,
            'z-60 -translate-x-1/2 -translate-y-1/2 rounded-md bg-accent-9 px-2 py-1 text-xs font-medium whitespace-nowrap text-on-accent shadow-sm',
          )}
        >
          {side === 'left' ? t('Dock left') : t('Dock right')}
        </span>
      </Fragment>
    );
  });
}

function FloatResizeHandles({
  corner,
}: {
  corner: (typeof chatLayoutUtils.FLOAT_CORNERS)[number];
}) {
  return floatMove.resizeHandlesFor(corner).map((handle) => (
    <div
      key={floatMove.resizeHandleKey(handle)}
      aria-hidden
      data-float-resize={floatMove.resizeHandleKey(handle)}
      className={cn(
        'absolute z-20 touch-none',
        RESIZE_CURSOR[handle.cursor],
        handle.x && handle.y
          ? 'size-4'
          : handle.x
          ? 'inset-y-3 w-2'
          : 'inset-x-3 h-2',
        handle.x === 'left' && '-left-1',
        handle.x === 'right' && '-right-1',
        handle.y === 'top' && '-top-1',
        handle.y === 'bottom' && '-bottom-1',
      )}
    >
      {handle.x && handle.y && (
        <span
          className={cn(
            'absolute size-2.5 border-gray-8 opacity-0 transition-opacity duration-(--dur-micro) ease-[ease] group-hover/float:opacity-100',
            handle.x === 'left'
              ? 'left-1.5 border-l-2'
              : 'right-1.5 border-r-2',
            handle.y === 'top' ? 'top-1.5 border-t-2' : 'bottom-1.5 border-b-2',
            handle.x === 'left' && handle.y === 'top' && 'rounded-tl-md',
            handle.x === 'right' && handle.y === 'top' && 'rounded-tr-md',
            handle.x === 'left' && handle.y === 'bottom' && 'rounded-bl-md',
            handle.x === 'right' && handle.y === 'bottom' && 'rounded-br-md',
          )}
        />
      )}
    </div>
  ));
}

function floatStyle(rect: FloatRect | null): React.CSSProperties | undefined {
  if (!rect) return undefined;
  return {
    width: rect.w,
    height: rect.h,
    transform: `translate(${rect.x}px, ${rect.y}px)`,
  };
}

function ChatAnnouncer() {
  const announcement = useChatPanel((s) => s.announcement);
  return (
    <div aria-live="polite" role="status" className="sr-only">
      {announcement && <span key={announcement.id}>{announcement.text}</span>}
    </div>
  );
}

function useChatKeys({
  chatWidth,
  sheet,
}: {
  chatWidth: ChatWidth;
  sheet: ReturnType<typeof useChatSheet>;
}) {
  const latest = useRef({ chatWidth, sheet });
  latest.current = { chatWidth, sheet };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) =>
      handleChatKey({ event, ...latest.current });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function handleChatKey({
  event,
  chatWidth,
  sheet,
}: {
  event: KeyboardEvent;
  chatWidth: ChatWidth;
  sheet: ReturnType<typeof useChatSheet>;
}): void {
  const full = chatWidth === 'full';
  const focusInChat = chatDom.inChat(document.activeElement);
  const shortcut = chatDom.shortcutOf(event);
  if (shortcut === 'newChat') {
    event.preventDefault();
    chatPanelUtils.startNewChat();
    if (!full && chatWidth !== 'sheet' && windowSizeHooks.isPhone()) {
      sheet.show();
    }
    return;
  }
  if (shortcut === 'toggle') {
    event.preventDefault();
    if (chatWidth === 'sheet') {
      sheet.hide();
    } else if (!full && windowSizeHooks.isPhone()) {
      sheet.show();
    } else if (full || (chatWidth !== 'closed' && !focusInChat)) {
      chatDom.composer()?.focus();
    } else {
      useChatPanel.getState().setOpen(chatWidth === 'closed');
    }
    return;
  }
  if (
    event.key === 'Escape' &&
    !full &&
    chatWidth !== 'closed' &&
    focusInChat &&
    !hasText(document.activeElement) &&
    !hasText(chatDom.composer()) &&
    chatDom.escapeFree(event)
  ) {
    chatDom.claimEscape(event);
    if (chatWidth === 'sheet') sheet.hide();
    else useChatPanel.getState().setOpen(false);
  }
}

function cancelOnEscape(event: React.PointerEvent<HTMLElement>): void {
  const handle = event.currentTarget;
  const pointerId = event.pointerId;
  const onKey = (key: KeyboardEvent) => {
    if (key.key !== 'Escape') return;
    key.preventDefault();
    key.stopImmediatePropagation();
    handle.releasePointerCapture(pointerId);
  };
  window.addEventListener('keydown', onKey, true);
  handle.addEventListener(
    'lostpointercapture',
    () => window.removeEventListener('keydown', onKey, true),
    { once: true },
  );
}

function hasText(element: Element | null): boolean {
  return (
    (element instanceof HTMLTextAreaElement ||
      element instanceof HTMLInputElement) &&
    element.value.trim().length > 0
  );
}

function stateObject(state: unknown): Record<string, unknown> {
  return isObject(state) ? state : {};
}

function ChatRouterBinding() {
  const navigate = useNavigate();
  const location = useLocation();
  const fullPage = useShellHandle().chat === 'full';
  const latest = useRef({ location, fullPage });
  latest.current = { location, fullPage };

  useLayoutEffect(() => chatPanelUtils.routeCommitted(), [location.key]);

  useEffect(
    () =>
      chatPanelUtils.bindRouter({
        navigate: (target) =>
          navigate(target.to, { replace: target.replace, state: target.state }),
        location: () => latest.current.location,
        isFullPage: () => latest.current.fullPage,
      }),
    [navigate],
  );

  return null;
}

function useComposerFocus({
  panelRef,
  visible,
}: {
  panelRef: React.RefObject<HTMLDivElement | null>;
  visible: boolean;
}) {
  const wasVisible = useRef(visible);
  const returnTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (visible === wasVisible.current) return;
    wasVisible.current = visible;
    const panel = panelRef.current;
    if (visible) {
      const active = document.activeElement;
      returnTo.current =
        active instanceof HTMLElement && active !== document.body
          ? active
          : null;
      return panel ? focusComposerWhenReady(panel) : undefined;
    }
    const active = document.activeElement;
    const focusLeftWithPanel =
      !active || active === document.body || panel?.contains(active);
    if (focusLeftWithPanel && returnTo.current?.isConnected) {
      returnTo.current.focus({ preventScroll: true });
    }
    returnTo.current = null;
  }, [visible, panelRef]);
}

function focusComposerWhenReady(panel: HTMLElement): (() => void) | undefined {
  const focus = () => {
    const input = panel.querySelector('textarea');
    if (!input) return false;
    input.focus({ preventScroll: true });
    return true;
  };
  if (focus()) return undefined;
  const observer = new MutationObserver(() => {
    if (focus()) stop();
  });
  const onElsewhere = (event: Event) => {
    if (!(event.target instanceof Node) || !panel.contains(event.target)) {
      stop();
    }
  };
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    HANDOFF_STOP_EVENTS.forEach((name) =>
      document.removeEventListener(name, onElsewhere, true),
    );
  };
  observer.observe(panel, { childList: true, subtree: true });
  HANDOFF_STOP_EVENTS.forEach((name) =>
    document.addEventListener(name, onElsewhere, true),
  );
  const timer = setTimeout(stop, HANDOFF_MAX_MS);
  return stop;
}

const HANDOFF_STOP_EVENTS = ['focusin', 'pointerdown', 'keydown'] as const;
const HANDOFF_MAX_MS = 5000;
const PREWARM_MS = 800;
const BUILDER_CARD_CHROME = 14;
const PREVIEW_LABEL_SPACE = 48;
const DOCK_SIDES: ChatPanelSide[] = ['left', 'right'];
const RESIZE_CURSOR = {
  nwse: 'cursor-nwse-resize',
  nesw: 'cursor-nesw-resize',
  ew: 'cursor-ew-resize',
  ns: 'cursor-ns-resize',
} as const;
let pendingCapture: string | null = null;
