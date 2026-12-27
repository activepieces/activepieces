import { isObject, tryCatch } from '@activepieces/core-utils';
import { t } from 'i18next';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useLocation, useMatches, useNavigate } from 'react-router-dom';

import { queryClient } from '@/app/query-client';
import { useEmbedding } from '@/components/providers/embed-provider';
import { aiModelUtils } from '@/features/agents/ai-model/hooks';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { ChatDropZoneProvider } from '@/features/chat/lib/chat-drop-zone';
import { chatScrollAnchor } from '@/features/chat/lib/chat-scroll-anchor';
import { chatAutoOpen } from '@/features/workspace/lib/chat-auto-open';
import {
  ChatWidth,
  DockDrag,
  FloatCorner,
  FloatRect,
  chatLayoutUtils,
} from '@/features/workspace/lib/chat-layout';
import {
  ChatPanelSide,
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import {
  railUtils,
  useRailOpen,
} from '@/features/workspace/lib/rail-collapsed';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import { useSessionProjectId } from '@/hooks/use-session-project-id';
import { lazyWithRetry } from '@/lib/lazy-with-retry';
import { useShellHandle } from '@/lib/shell-handle';
import { cn } from '@/lib/utils';

import { FollowAlongController } from './follow-along-controller';
import { floatMove } from './use-float-move';
import { useKeyboardInset } from './use-keyboard-inset';
import { useSheetSwipe } from './use-sheet-swipe';

const loadChatChrome = () =>
  import('./chat-chrome').then((m) => ({ default: m.ChatChrome }));
const ChatChrome = lazyWithRetry(loadChatChrome, 'chat-chrome');

function useCardWidth({ folded = false }: { folded?: boolean } = {}): number {
  const railOpen = useRailOpen() && (!folded || railUtils.keptOpenWithChat());
  const viewportWidth = windowSizeHooks.useViewportWidth();
  const builder = useShellHandle().shell === 'builder';
  return chatLayoutUtils.cardInnerWidth({
    viewportWidth,
    railOpen,
    chrome: builder ? chatLayoutUtils.BUILDER_CARD_CHROME : undefined,
  });
}

function useDockWidth({
  dragWidth = null,
  folded = false,
}: {
  dragWidth?: number | null;
  folded?: boolean;
} = {}): number {
  const savedWidth = useChatPanel((s) => s.dockWidth);
  const cardWidth = useCardWidth({ folded });
  return chatLayoutUtils.shownDockWidth({
    savedWidth: dragWidth ?? savedWidth,
    cardWidth,
  });
}

export function useOverlay({
  full,
  folded = false,
}: {
  full: boolean;
  folded?: boolean;
}): boolean {
  const cardWidth = useCardWidth({ folded });
  return (
    useShellHandle().shell === 'builder' &&
    !full &&
    chatLayoutUtils.overlaysPage({ cardWidth })
  );
}

export function useShownChatWidth(): ChatWidth {
  const chatWidth = useChatWidth();
  const overlay = useOverlay({ full: chatWidth === 'full' });
  return chatWidth === 'right' && overlay ? 'left' : chatWidth;
}

export function useFloating(): { canFloat: boolean; floating: boolean } {
  const fits = useSyncExternalStore(
    windowSizeHooks.subscribe,
    chatLayoutUtils.canFloat,
  );
  const embedded = useEmbedding().embedState.isEmbedded;
  const saved = useChatPanel((s) => s.floating);
  const canFloat = fits && !embedded;
  return { canFloat, floating: canFloat && saved };
}

export function useChatWidth(): ChatWidth {
  const fullPage = useShellHandle().chat === 'full';
  const chatOn = useChatOn();
  const sheetOpen = useLocation().hash === chatPanelUtils.SHEET_HASH;
  const docked = useChatPanel((s) => s.open);
  const mode = useChatPanel((s) => s.mode);
  const { floating } = useFloating();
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
  const [edgeDrag, setEdgeDrag] = useState<DockDrag | null>(null);
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const edgeGrab = useRef(0);
  const scrimRef = useRef<HTMLButtonElement>(null);
  const sheet = useChatSheet();
  const full = chatWidth === 'full';
  const visible = chatWidth !== 'closed';
  const sheetOpen = chatWidth === 'sheet';
  const phone = windowSizeHooks.useIsPhone() && !full;
  const width = useDockWidth({ dragWidth: edgeDrag?.width ?? null });
  const cardWidth = useCardWidth();
  const overlay = useOverlay({ full });
  const dockOverlay = useOverlay({ full, folded: true });
  const side = full || overlay ? 'left' : mode;
  const dropZone = useCallback(
    () => (full ? pageRootRef?.current : null) ?? panelRef.current,
    [full, pageRootRef],
  );
  const { canFloat, floating: floatingSaved } = useFloating();
  const move = floatMove.useFloatMove({
    panelRef,
    chatWidth,
    canFloat,
    overlay: dockOverlay,
  });
  const floatAnchor = useChatPanel((s) => s.floatAnchor);
  const floatSize = useChatPanel((s) => s.floatSize);
  const drag = move.drag;
  const floating =
    drag !== null ||
    chatWidth === 'floating' ||
    (chatWidth === 'closed' && floatingSaved);
  const bounds = floatMove.useFloatBounds({
    panelRef,
    enabled: floating && visible,
  });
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

  const pointerWidth = (event: React.PointerEvent<HTMLDivElement>) => {
    const card = panelRef.current?.parentElement?.getBoundingClientRect();
    if (!card) return width;
    return side === 'left'
      ? event.clientX - card.left
      : card.right - event.clientX;
  };

  const dragAt = (event: React.PointerEvent<HTMLDivElement>): DockDrag =>
    chatLayoutUtils.dragOutcome({
      rawWidth: pointerWidth(event) - edgeGrab.current,
      cardWidth,
    });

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
        onPointerDownCapture={claimPanel}
        onKeyDownCapture={claimPanel}
        data-floating={floating || undefined}
        data-overlay={dockOverlay || undefined}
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
                'group/float absolute top-0 left-0 z-50 flex flex-col rounded-xl border bg-panel shadow-lg [view-transition-name:ap-chat] dark:border-gray-7',
                (!visible || !floatRect) && 'invisible',
                move.settling &&
                  'transition-[transform,width,height] motion-reduce:transition-none',
                move.settling === 'magnet' &&
                  'duration-160 ease-(--ease-ap-out)',
                move.settling === 'cancel' &&
                  'duration-(--dur-move) ease-[cubic-bezier(0.2,0,0,1)]',
                move.settling === 'pin' &&
                  'duration-(--dur-fast) ease-(--ease-ap-out)',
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
              : {
                  width: full || floating ? '100%' : `${width}px`,
                  translate: edgeDrag?.overshoot
                    ? `${
                        side === 'left'
                          ? -edgeDrag.overshoot
                          : edgeDrag.overshoot
                      }px`
                    : undefined,
                }
          }
          className={cn(
            '@container/chat flex flex-col transition-opacity duration-(--dur-fast) ease-(--ease-ap-out)',
            edgeDrag?.closes && 'opacity-40',
            phone
              ? 'min-h-0 flex-1'
              : floating
              ? 'absolute inset-0 overflow-hidden rounded-[inherit]'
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
        {visible && floating && drag?.kind !== 'move' && (
          <FloatResizeHandles
            corner={floatAnchor?.corner ?? 'bottom-right'}
            resizing={drag?.kind === 'resize'}
          />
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
              edgeGrab.current = pointerWidth(event) - width;
              setEdgeDrag({ width, overshoot: 0, closes: false });
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                setEdgeDrag(dragAt(event));
              }
            }}
            onPointerUp={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId))
                return;
              const outcome = dragAt(event);
              setEdgeDrag(null);
              if (outcome.closes) {
                useChatPanel.getState().setOpen(false);
                useChatPanel.getState().announce(t('Chat closed.'));
                return;
              }
              useChatPanel.getState().setDockWidth(outcome.width);
            }}
            onLostPointerCapture={() => setEdgeDrag(null)}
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
                edgeDrag === null ? 'opacity-0' : 'opacity-100',
              )}
            />
          </div>
        )}
      </aside>
      {(drag?.undocking || move.collapsing) && !overlay && (
        <div
          aria-hidden
          style={{ width: move.collapsing ? 0 : width }}
          className={cn(
            'shrink-0 bg-gray-1 transition-[width] duration-(--dur-move) ease-(--ease-ap-out) motion-reduce:transition-none',
            side === 'right' ? 'order-last border-l' : 'border-r',
          )}
        />
      )}
      {drag?.kind === 'move' && <DockPreview side={drag.side} />}
    </>
  );
}

function DockPreview({ side }: { side: ChatPanelSide | null }) {
  const width = useDockWidth({ folded: true });
  return chatLayoutUtils.DOCK_SIDES.map((each) => (
    <div
      key={each}
      aria-hidden
      data-dock-preview={each}
      style={{ width }}
      className={cn(
        'pointer-events-none absolute inset-y-0 z-40 border-accent-9/50 bg-accent-9/10 transition-opacity ease-(--ease-ap-out) motion-reduce:duration-75',
        each === 'left'
          ? 'left-0 rounded-l-[11px] border-r'
          : 'right-0 rounded-r-[11px] border-l',
        side === each
          ? 'opacity-100 duration-(--dur-fast)'
          : 'opacity-0 duration-(--dur-micro)',
      )}
    />
  ));
}

function FloatResizeHandles({
  corner,
  resizing,
}: {
  corner: FloatCorner;
  resizing: boolean;
}) {
  return (
    <>
      {floatMove.RESIZE_HANDLES.map(({ x, y }) => (
        <div
          key={`${x}-${y}`}
          aria-hidden
          data-float-resize
          data-x={x ?? undefined}
          data-y={y ?? undefined}
          style={{ cursor: floatMove.handleCursor({ x, y }) }}
          className={cn(
            'absolute z-20 touch-none',
            x && y
              ? 'size-[17px] pointer-coarse:size-[34px]'
              : x
              ? 'inset-y-1 w-[9px] pointer-coarse:inset-y-[9px] pointer-coarse:w-[18px]'
              : 'inset-x-1 h-[9px] pointer-coarse:inset-x-[9px] pointer-coarse:h-[18px]',
            x === 'left' &&
              (y
                ? '-left-[13px] pointer-coarse:-left-[25px]'
                : '-left-[7px] pointer-coarse:-left-[13px]'),
            x === 'right' &&
              (y
                ? '-right-[13px] pointer-coarse:-right-[25px]'
                : '-right-[7px] pointer-coarse:-right-[13px]'),
            y === 'top' &&
              (x
                ? '-top-[13px] pointer-coarse:-top-[25px]'
                : '-top-[7px] pointer-coarse:-top-[13px]'),
            y === 'bottom' &&
              (x
                ? '-bottom-[13px] pointer-coarse:-bottom-[25px]'
                : '-bottom-[7px] pointer-coarse:-bottom-[13px]'),
          )}
        />
      ))}
      <svg
        aria-hidden
        viewBox="0 0 10 10"
        className={cn(
          'pointer-events-none absolute z-10 size-2.5 transition-colors duration-(--dur-micro) ease-[ease] group-has-[[data-float-resize]:hover]/float:text-gray-11',
          resizing ? 'text-gray-11' : 'text-gray-8',
          RESIZE_MARK[corner],
        )}
      >
        <path
          d="M9 1 1 9M9 5.5 5.5 9"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </>
  );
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
  const handle = useShellHandle();
  const railOpen = useRailOpen();
  const projectId = useSessionProjectId();
  const fullPage = handle.chat === 'full';
  const latest = useRef({ location, fullPage, handle, railOpen, projectId });
  latest.current = { location, fullPage, handle, railOpen, projectId };

  useLayoutEffect(() => chatPanelUtils.routeCommitted(), [location.key]);

  useEffect(() => {
    const current = latest.current;
    chatPanelUtils
      .applyDefault({
        page: chatAutoOpen.pageFor({
          pathname: location.pathname,
          handle: current.handle,
        }),
        railOpen: railUtils.railOpenWithDock(current.railOpen),
        canAnswer: () => chatCanAnswer(current.projectId),
      })
      .catch(() => undefined);
  }, [location.pathname]);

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

async function chatCanAnswer(projectId: string | null): Promise<boolean> {
  const key = projectId ?? '';
  const failedAt = failedModelChecks.get(key);
  if (failedAt !== undefined && Date.now() - failedAt < MODEL_RETRY_MS) {
    return false;
  }
  const options = await tryCatch(() =>
    queryClient.ensureQueryData({
      ...aiModelUtils.modelOptionsQuery({
        projectId: projectId ?? undefined,
        surface: 'chat',
      }),
      staleTime: MODEL_STALE_MS,
      revalidateIfStale: true,
    }),
  );
  if (options.error) {
    failedModelChecks.set(key, Date.now());
    return false;
  }
  return aiModelUtils.hasAnyModel({ options: options.data });
}

function claimPanel(): void {
  useChatPanel.getState().claim();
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
      if (useChatPanel.getState().byDefault) return;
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
    return document.activeElement === input;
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
  observer.observe(panel, {
    childList: true,
    subtree: true,
    attributeFilter: ['class', 'style'],
  });
  HANDOFF_STOP_EVENTS.forEach((name) =>
    document.addEventListener(name, onElsewhere, true),
  );
  const timer = setTimeout(stop, HANDOFF_MAX_MS);
  return stop;
}

const HANDOFF_STOP_EVENTS = ['focusin', 'pointerdown', 'keydown'] as const;
const HANDOFF_MAX_MS = 5000;
const PREWARM_MS = 800;
const RESIZE_MARK: Record<FloatCorner, string> = {
  'bottom-right': 'top-[6px] left-[6px] rotate-180',
  'bottom-left': 'top-[6px] right-[6px] -scale-y-100',
  'top-right': 'bottom-[6px] left-[6px] -scale-x-100',
  'top-left': 'right-[6px] bottom-[6px]',
};
let pendingCapture: string | null = null;
const failedModelChecks = new Map<string, number>();
const MODEL_RETRY_MS = 60_000;
const MODEL_STALE_MS = 5 * 60_000;
