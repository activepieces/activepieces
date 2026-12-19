import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import {
  ChatWidth,
  FloatBounds,
  FloatCorner,
  FloatRect,
  MOTION,
  chatLayoutUtils,
} from '@/features/workspace/lib/chat-layout';
import {
  ChatPanelSide,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { layoutMove } from '@/features/workspace/lib/layout-move';

function useFloatBounds({
  panelRef,
  enabled,
}: {
  panelRef: React.RefObject<HTMLElement | null>;
  enabled: boolean;
}): FloatBounds | null {
  const [bounds, setBounds] = useState<FloatBounds | null>(null);
  useLayoutEffect(() => {
    const card = panelRef.current?.parentElement;
    if (!card || !enabled) return;
    const read = () =>
      setBounds((prev) =>
        prev?.width === card.clientWidth && prev.height === card.clientHeight
          ? prev
          : { width: card.clientWidth, height: card.clientHeight },
      );
    read();
    const observer = new ResizeObserver(read);
    observer.observe(card);
    return () => observer.disconnect();
  }, [panelRef, enabled]);
  return bounds;
}

function useFloatMove({
  panelRef,
  chatWidth,
  canFloat,
  overlay,
}: {
  panelRef: React.RefObject<HTMLElement | null>;
  chatWidth: ChatWidth;
  canFloat: boolean;
  overlay: boolean;
}) {
  const [drag, setDrag] = useState<FloatDrag | null>(null);
  const [settling, setSettling] = useState<FloatSettle | null>(null);
  const [collapsing, setCollapsing] = useState(false);
  const session = useRef<FloatSession | null>(null);
  const frame = useRef(0);
  const settleTimer = useRef(0);
  const shownSide = useRef<ChatPanelSide | null>(null);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(settleTimer.current);
      teardown(session.current);
      session.current = null;
      useChatPanel.getState().previewDock(null);
    },
    [],
  );

  const end = () => {
    const current = session.current;
    session.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    teardown(current);
    return current;
  };

  const settle = ({ kind, spacer }: { kind: FloatSettle; spacer: boolean }) => {
    clearTimeout(settleTimer.current);
    setSettling(kind);
    setCollapsing(spacer);
    settleTimer.current = window.setTimeout(() => {
      setSettling(null);
      setCollapsing(false);
    }, MOTION.move * 1000);
  };

  const show = (current: FloatSession) => {
    const rect = current.rect;
    if (!rect) return;
    if (current.side !== shownSide.current) {
      shownSide.current = current.side;
      clearTimeout(settleTimer.current);
      setSettling('pin');
      settleTimer.current = window.setTimeout(
        () => setSettling(null),
        MOTION.fast * 1000,
      );
    }
    flushSync(() =>
      setDrag({
        rect,
        side: current.side,
        undocking: !current.floating,
        kind: current.kind === 'move' ? 'move' : 'resize',
      }),
    );
  };

  const cancel = () => {
    const current = end();
    useChatPanel.getState().previewDock(null);
    const panel = panelRef.current;
    if (current && panel?.hasPointerCapture(current.pointerId)) {
      panel.releasePointerCapture(current.pointerId);
    }
    if (current?.active && current.kind === 'move' && !current.floating) {
      layoutMove.run({ waitForRoute: false, update: () => setDrag(null) });
      return;
    }
    if (current?.active) settle({ kind: 'cancel', spacer: false });
    setDrag(null);
  };

  const advance = (event: React.PointerEvent<HTMLElement>) => {
    const current = session.current;
    if (!current || event.pointerId !== current.pointerId) return null;
    if (current.chatWidth !== chatWidth || !useChatPanel.getState().open) {
      cancel();
      return null;
    }
    const moved = Math.hypot(
      event.clientX - current.start.x,
      event.clientY - current.start.y,
    );
    if (!current.active && moved < current.threshold) return null;
    if (!current.active) {
      current.active = true;
      holdCursor('grabbing');
    }
    current.at = { x: event.clientX, y: event.clientY };
    const at = { session: current, ...current.at };
    Object.assign(
      current,
      current.kind === 'move'
        ? moveTo(at)
        : resizeTo({ ...at, handle: current.kind }),
    );
    current.previewed ||= current.side !== null;
    useChatPanel.getState().previewDock(current.side);
    return current;
  };

  const reflow = (card: HTMLElement) => {
    const current = session.current;
    if (!current) return;
    const live = boxOf(card);
    if (!current.previewed) {
      const same =
        live.width === current.box.width && live.height === current.box.height;
      if (!same) cancel();
      return;
    }
    current.live = live;
    if (current.at)
      current.rect = moveTo({ session: current, ...current.at }).rect;
    show(current);
  };

  return {
    drag,
    settling,
    collapsing,
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      const panel = panelRef.current;
      const card = panel?.parentElement;
      const kind = dragKindOf(event.target);
      const docked = chatWidth === 'left' || chatWidth === 'right';
      if (!panel || !card || !kind || session.current || !canFloat) return;
      if (!event.isPrimary || event.button !== 0) return;
      if (!docked && chatWidth !== 'floating') return;
      event.preventDefault();
      panel.setPointerCapture(event.pointerId);
      const own = panel.getBoundingClientRect();
      const box = boxOf(card);
      const { floatSize } = useChatPanel.getState();
      const size = docked
        ? chatLayoutUtils.floatRectFor({
            anchor: null,
            size: floatSize,
            bounds: box,
          })
        : { w: own.width, h: own.height };
      session.current = {
        pointerId: event.pointerId,
        threshold: docked
          ? UNDOCK_DISTANCE
          : event.pointerType === 'mouse'
          ? MOUSE_THRESHOLD
          : TOUCH_THRESHOLD,
        kind,
        floating: !docked,
        active: kind !== 'move',
        armed: !docked,
        start: { x: event.clientX, y: event.clientY },
        chatWidth,
        box,
        from: {
          x: own.left - box.left,
          y: own.top - box.top,
          w: own.width,
          h: own.height,
        },
        size: { w: size.w, h: size.h },
        keep: kind === 'move' ? 'top-left' : keepFor(kind),
        rect: null,
        side: null,
        previewed: false,
        sides: overlay ? OVERLAY_SIDES : chatLayoutUtils.DOCK_SIDES,
        live: box,
        at: null,
        cleanup: listenForCancel({ cancel, card, reflow }),
      };
      clearTimeout(settleTimer.current);
      setSettling(null);
      if (kind !== 'move') holdCursor(handleCursor(kind));
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const current = advance(event);
      if (!current || frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        show(current);
      });
    },
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerId !== session.current?.pointerId) return;
      if (!advance(event) && !session.current) return;
      const done = end();
      if (!done?.active || !done.rect) {
        setDrag(null);
        return;
      }
      const panel = useChatPanel.getState();
      const side = done.side;
      if (done.kind === 'move' && side) {
        layoutMove.run({
          waitForRoute: false,
          update: () => {
            setDrag(null);
            panel.dock(side);
            panel.previewDock(null);
          },
        });
        return;
      }
      const rect =
        done.kind === 'move'
          ? magnetize({ rect: landing(done), bounds: done.box })
          : done.rect;
      settle({ kind: 'magnet', spacer: !done.floating });
      panel.placeFloat({
        anchor: chatLayoutUtils.anchorFor({ rect, bounds: done.box }),
        size: { w: rect.w, h: rect.h },
      });
      setDrag(null);
    },
    onLostPointerCapture: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerId === session.current?.pointerId) cancel();
    },
  };
}

function moveTo({
  session,
  x,
  y,
}: {
  session: FloatSession;
  x: number;
  y: number;
}): FloatStep {
  const intent = placeIn({ session, box: session.box, x, y });
  const shown = placeIn({ session, box: session.live, x, y });
  const armed =
    session.armed ||
    (intent.overshoot.left === 0 &&
      intent.overshoot.right === 0 &&
      Math.min(intent.distance.left, intent.distance.right) > UNDOCK_DISTANCE);
  const band = (over: number) =>
    chatLayoutUtils.prefersReducedMotion()
      ? 0
      : Math.min(over * RUBBER_FACTOR, RUBBER_MAX);
  const side = armed
    ? dockIntent({
        sides: session.sides,
        current: session.side,
        overshoot: intent.overshoot,
        distance: intent.distance,
      })
    : null;
  const inset = chatLayoutUtils.FLOAT_INSET;
  const shownX =
    side === 'left'
      ? inset - band(shown.overshoot.left)
      : side === 'right'
      ? session.live.width - inset - shown.rect.w + band(shown.overshoot.right)
      : shown.rect.x - band(shown.overshoot.left) + band(shown.overshoot.right);
  return { rect: { ...shown.rect, x: Math.round(shownX) }, side, armed };
}

function landing(session: FloatSession): FloatRect {
  if (!session.at || !session.rect) return session.rect ?? session.from;
  return (
    moveTo({ session: { ...session, live: session.box }, ...session.at })
      .rect ?? session.rect
  );
}

function placeIn({
  session,
  box,
  x,
  y,
}: {
  session: FloatSession;
  box: FloatBox;
  x: number;
  y: number;
}) {
  const { from, start, size } = session;
  const grabX = start.x - session.box.left - from.x;
  const px = x - box.left;
  const raw = {
    x: px - (session.floating ? grabX : Math.min(grabX, size.w - GRAB_MARGIN)),
    y: y - box.top - (start.y - session.box.top - from.y),
    w: size.w,
    h: size.h,
  };
  const rect = chatLayoutUtils.clampFloatRect({ rect: raw, bounds: box });
  const inset = chatLayoutUtils.FLOAT_INSET;
  return {
    rect,
    overshoot: {
      left: Math.max(inset - raw.x, 0),
      right: Math.max(raw.x + rect.w - (box.width - inset), 0),
    },
    distance: { left: px, right: box.width - px },
  };
}

function resizeTo({
  session,
  handle,
  x,
  y,
}: {
  session: FloatSession;
  handle: ResizeHandle;
  x: number;
  y: number;
}): FloatStep {
  const { from, start } = session;
  const dx = handle.x === null ? 0 : x - start.x;
  const dy = handle.y === null ? 0 : y - start.y;
  const left = handle.x === 'left';
  const top = handle.y === 'top';
  return {
    rect: chatLayoutUtils.clampFloatRect({
      rect: {
        x: from.x + (left ? dx : 0),
        y: from.y + (top ? dy : 0),
        w: from.w + (left ? -dx : dx),
        h: from.h + (top ? -dy : dy),
      },
      bounds: session.box,
      keep: session.keep,
    }),
    side: null,
    armed: session.armed,
  };
}

function dockIntent({
  sides,
  current,
  overshoot,
  distance,
}: {
  sides: readonly ChatPanelSide[];
  current: ChatPanelSide | null;
  overshoot: Record<ChatPanelSide, number>;
  distance: Record<ChatPanelSide, number>;
}): ChatPanelSide | null {
  const keeps = (side: ChatPanelSide) =>
    overshoot[side] >= DOCK_KEEP_OVERSHOOT ||
    distance[side] <= DOCK_KEEP_DISTANCE;
  const shows = (side: ChatPanelSide) =>
    overshoot[side] >= DOCK_SHOW_OVERSHOOT ||
    distance[side] <= DOCK_SHOW_DISTANCE;
  if (current && keeps(current)) return current;
  return sides.find(shows) ?? null;
}

function magnetize({
  rect,
  bounds,
}: {
  rect: FloatRect;
  bounds: FloatBounds;
}): FloatRect {
  const inset = chatLayoutUtils.FLOAT_INSET;
  const snap = ({ value, max }: { value: number; max: number }) => {
    if (value - inset < MAGNET_DISTANCE) return inset;
    if (max - value < MAGNET_DISTANCE) return max;
    return value;
  };
  return {
    ...rect,
    x: snap({ value: rect.x, max: bounds.width - inset - rect.w }),
    y: snap({ value: rect.y, max: bounds.height - inset - rect.h }),
  };
}

function moveByKey(
  event: Pick<
    React.KeyboardEvent,
    'key' | 'altKey' | 'shiftKey' | 'preventDefault'
  >,
): void {
  const panel = useChatPanel.getState();
  if (event.altKey) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const overlay = document
      .getElementById(chatLayoutUtils.PANEL_ID)
      ?.hasAttribute('data-overlay');
    if (overlay && event.key === 'ArrowRight') return;
    event.preventDefault();
    panel.dock(event.key === 'ArrowLeft' ? 'left' : 'right');
    return;
  }
  const step = ARROW_STEPS[event.key];
  const card = document.getElementById(chatLayoutUtils.PANEL_ID)?.parentElement;
  if (!step || !card || chatLayoutUtils.isDocked(panel)) return;
  event.preventDefault();
  const bounds = { width: card.clientWidth, height: card.clientHeight };
  const rect = chatLayoutUtils.floatRectFor({
    anchor: panel.floatAnchor,
    size: panel.floatSize,
    bounds,
  });
  const scale = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
  const moved = chatLayoutUtils.clampFloatRect({
    rect: { ...rect, x: rect.x + step.x * scale, y: rect.y + step.y * scale },
    bounds,
  });
  panel.placeFloat({
    anchor: chatLayoutUtils.anchorFor({ rect: moved, bounds }),
    size: { w: moved.w, h: moved.h },
  });
}

function keepFor({ x, y }: ResizeHandle): FloatCorner {
  return `${y === 'top' ? 'bottom' : 'top'}-${x === 'left' ? 'right' : 'left'}`;
}

function handleCursor({ x, y }: ResizeHandle): string {
  if (x && y) {
    return (x === 'left') === (y === 'top') ? 'nwse-resize' : 'nesw-resize';
  }
  return x ? 'ew-resize' : 'ns-resize';
}

function dragKindOf(target: EventTarget): FloatSession['kind'] | null {
  if (!(target instanceof Element)) return null;
  const handle = target.closest<HTMLElement>('[data-float-resize]');
  if (handle) {
    const { x, y } = handle.dataset;
    return {
      x: x === 'left' || x === 'right' ? x : null,
      y: y === 'top' || y === 'bottom' ? y : null,
    };
  }
  if (!target.closest('[data-chat-header]')) return null;
  return target.closest(NOT_DRAGGABLE) ? null : 'move';
}

function holdCursor(cursor: string): void {
  const root = document.documentElement;
  root.dataset.chatDrag = '';
  root.style.cursor = cursor;
}

function teardown(current: FloatSession | null): void {
  current?.cleanup();
  const root = document.documentElement;
  delete root.dataset.chatDrag;
  root.style.removeProperty('cursor');
}

function boxOf(card: HTMLElement): FloatBox {
  const rect = card.getBoundingClientRect();
  return {
    left: rect.left + card.clientLeft,
    top: rect.top + card.clientTop,
    width: card.clientWidth,
    height: card.clientHeight,
  };
}

function listenForCancel({
  cancel,
  card,
  reflow,
}: {
  cancel: () => void;
  card: HTMLElement;
  reflow: (card: HTMLElement) => void;
}): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancel();
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') cancel();
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('blur', cancel);
  window.addEventListener('resize', cancel);
  document.addEventListener('visibilitychange', onHidden);
  const stopChat = useChatPanel.subscribe((chat, prev) => {
    if (
      chat.open !== prev.open ||
      chat.floating !== prev.floating ||
      chat.mode !== prev.mode
    ) {
      cancel();
    }
  });
  const resized = new ResizeObserver(() => reflow(card));
  resized.observe(card);
  return () => {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('resize', cancel);
    document.removeEventListener('visibilitychange', onHidden);
    stopChat();
    resized.disconnect();
  };
}

const RESIZE_HANDLES: ResizeHandle[] = [
  { x: null, y: 'top' },
  { x: null, y: 'bottom' },
  { x: 'left', y: null },
  { x: 'right', y: null },
  { x: 'left', y: 'top' },
  { x: 'right', y: 'top' },
  { x: 'left', y: 'bottom' },
  { x: 'right', y: 'bottom' },
];
const OVERLAY_SIDES: readonly ChatPanelSide[] = ['left'];
const NOT_DRAGGABLE =
  'button, a, input, textarea, select, label, [contenteditable], [role="menuitem"], [role="button"], [data-no-drag]';
const MOUSE_THRESHOLD = 4;
const TOUCH_THRESHOLD = 8;
const UNDOCK_DISTANCE = 24;
const GRAB_MARGIN = 48;
const RUBBER_FACTOR = 0.15;
const RUBBER_MAX = 6;
const MAGNET_DISTANCE = 24;
const DOCK_SHOW_OVERSHOOT = 32;
const DOCK_KEEP_OVERSHOOT = 12;
const DOCK_SHOW_DISTANCE = 24;
const DOCK_KEEP_DISTANCE = 48;
const KEY_STEP = 16;
const KEY_STEP_LARGE = 64;
const ARROW_STEPS: Record<string, { x: number; y: number } | undefined> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

export const floatMove = {
  useFloatMove,
  useFloatBounds,
  moveByKey,
  RESIZE_HANDLES,
  keepFor,
  handleCursor,
};

export type FloatDrag = {
  rect: FloatRect;
  side: ChatPanelSide | null;
  undocking: boolean;
  kind: 'move' | 'resize';
};
type FloatBox = FloatBounds & { left: number; top: number };
export type ResizeHandle = {
  x: 'left' | 'right' | null;
  y: 'top' | 'bottom' | null;
};
type FloatSettle = 'magnet' | 'cancel' | 'pin';
type FloatStep = Pick<FloatSession, 'rect' | 'side' | 'armed'>;
type FloatSession = {
  pointerId: number;
  threshold: number;
  kind: 'move' | ResizeHandle;
  floating: boolean;
  active: boolean;
  armed: boolean;
  start: { x: number; y: number };
  chatWidth: ChatWidth;
  box: FloatBox;
  from: FloatRect;
  size: { w: number; h: number };
  keep: FloatCorner;
  rect: FloatRect | null;
  side: ChatPanelSide | null;
  previewed: boolean;
  sides: readonly ChatPanelSide[];
  live: FloatBox;
  at: { x: number; y: number } | null;
  cleanup: () => void;
};
