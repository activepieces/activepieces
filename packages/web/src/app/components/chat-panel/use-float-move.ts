import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import {
  ChatWidth,
  FloatBounds,
  FloatRect,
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
}: {
  panelRef: React.RefObject<HTMLElement | null>;
  chatWidth: ChatWidth;
  canFloat: boolean;
}) {
  const [drag, setDrag] = useState<FloatDrag | null>(null);
  const [settle, setSettle] = useState<FloatSettle | null>(null);
  const session = useRef<FloatSession | null>(null);
  const frame = useRef(0);

  const stop = () => {
    const current = session.current;
    session.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    current?.cleanup();
    delete document.documentElement.dataset.chatDrag;
    return current;
  };

  const cancel = () => {
    const current = stop();
    if (!current?.active) {
      setDrag(null);
      return;
    }
    if (current.kind === 'move' && !current.floating) {
      layoutMove.run({ waitForRoute: false, update: () => setDrag(null) });
      return;
    }
    setSettle('cancel');
    setDrag(null);
  };

  const begin = (event: React.PointerEvent<HTMLElement>) => {
    const panel = panelRef.current;
    const card = panel?.parentElement;
    const kind = dragKindOf(event.target);
    if (!panel || !card || !kind || session.current) return;
    if (!event.isPrimary || event.button !== 0) return;
    const docked = chatWidth === 'left' || chatWidth === 'right';
    if (!canFloat || (!docked && chatWidth !== 'floating')) return;
    if (!isGrip(event.target)) event.preventDefault();
    panel.setPointerCapture(event.pointerId);
    const box = cardBox(card);
    const own = panel.getBoundingClientRect();
    const release = () => {
      cancel();
      if (panel.hasPointerCapture(event.pointerId)) {
        panel.releasePointerCapture(event.pointerId);
      }
    };
    session.current = {
      pointerId: event.pointerId,
      threshold: !docked
        ? event.pointerType === 'mouse'
          ? MOUSE_THRESHOLD
          : TOUCH_THRESHOLD
        : UNDOCK_DISTANCE,
      kind,
      floating: !docked,
      active: kind !== 'move',
      armed: !docked,
      start: { x: event.clientX, y: event.clientY },
      box,
      from: {
        x: own.left - box.left,
        y: own.top - box.top,
        w: own.width,
        h: own.height,
      },
      rect: null,
      side: null,
      cleanup: listenForCancel(release),
    };
    setSettle(null);
    if (kind !== 'move') {
      document.documentElement.dataset.chatDrag = kind.cursor;
    }
  };

  const advance = (event: React.PointerEvent<HTMLElement>) => {
    const current = session.current;
    if (!current || event.pointerId !== current.pointerId) return null;
    const moved = Math.hypot(
      event.clientX - current.start.x,
      event.clientY - current.start.y,
    );
    if (!current.active && moved < current.threshold) return null;
    if (!current.active) {
      current.active = true;
      document.documentElement.dataset.chatDrag = 'grabbing';
    }
    const next =
      current.kind === 'move'
        ? moveTo({ session: current, x: event.clientX, y: event.clientY })
        : resizeTo({
            session: current,
            edges: current.kind,
            x: event.clientX,
            y: event.clientY,
          });
    current.rect = next.rect;
    current.side = next.side;
    return current;
  };

  const show = (current: FloatSession) => {
    if (!current.rect) return;
    setDrag({
      rect: current.rect,
      side: current.side,
      undocking: !current.floating,
      kind: current.kind === 'move' ? 'move' : 'resize',
    });
  };

  return {
    drag,
    settle,
    endSettle: () => setSettle(null),
    onPointerDown: begin,
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const current = advance(event);
      if (!current || frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        flushSync(() => show(current));
      });
    },
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerId !== session.current?.pointerId) return;
      advance(event);
      const done = stop();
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
          },
        });
        return;
      }
      const rect =
        done.kind === 'move'
          ? chatLayoutUtils.magnetize({ rect: done.rect, bounds: done.box })
          : done.rect;
      if (!sameRect(rect, done.rect)) setSettle('magnet');
      panel.placeFloat({
        anchor: chatLayoutUtils.anchorFor({
          rect,
          bounds: done.box,
          corner: done.kind === 'move' ? undefined : panel.floatAnchor?.corner,
        }),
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
}): { rect: FloatRect; side: ChatPanelSide | null } {
  const { box, from, start } = session;
  const size = session.floating
    ? from
    : chatLayoutUtils.floatRectFor({
        anchor: null,
        size: useChatPanel.getState().floatSize,
        bounds: box,
      });
  const startX = start.x - box.left;
  const grabX = session.floating
    ? startX - from.x
    : Math.min(startX - from.x, size.w - GRAB_MARGIN);
  const grabY = start.y - box.top - from.y;
  const px = x - box.left;
  const raw = {
    x: px - grabX,
    y: y - box.top - grabY,
    w: size.w,
    h: size.h,
  };
  const rect = chatLayoutUtils.clampFloatRect({ rect: raw, bounds: box });
  const inset = chatLayoutUtils.FLOAT_INSET;
  const overshoot = {
    left: Math.max(inset - raw.x, 0),
    right: Math.max(raw.x + rect.w - (box.width - inset), 0),
  };
  const distance = { left: px, right: box.width - px };
  if (!session.armed) {
    session.armed =
      overshoot.left === 0 &&
      overshoot.right === 0 &&
      Math.min(distance.left, distance.right) > ARM_DISTANCE;
  }
  const side = session.armed
    ? chatLayoutUtils.dockIntent({
        current: session.side,
        overshoot,
        distance,
      })
    : null;
  const band = (over: number) =>
    chatLayoutUtils.prefersReducedMotion()
      ? 0
      : Math.min(over * RUBBER_FACTOR, RUBBER_MAX);
  return {
    rect: {
      ...rect,
      x: Math.round(rect.x - band(overshoot.left) + band(overshoot.right)),
    },
    side,
  };
}

function resizeTo({
  session,
  edges,
  x,
  y,
}: {
  session: FloatSession;
  edges: ResizeEdges;
  x: number;
  y: number;
}): { rect: FloatRect; side: null } {
  const { box, from, start } = session;
  const inset = chatLayoutUtils.FLOAT_INSET;
  const minW = chatLayoutUtils.FLOAT_MIN_WIDTH;
  const maxW = chatLayoutUtils.FLOAT_MAX_WIDTH;
  const minH = chatLayoutUtils.FLOAT_MIN_HEIGHT;
  const dx = x - start.x;
  const dy = y - start.y;
  let left = from.x;
  let right = from.x + from.w;
  let top = from.y;
  let bottom = from.y + from.h;
  if (edges.x === 'left') {
    left = between({
      value: left + dx,
      min: Math.max(right - maxW, inset),
      max: right - minW,
    });
  }
  if (edges.x === 'right') {
    right = between({
      value: right + dx,
      min: left + minW,
      max: Math.min(left + maxW, box.width - inset),
    });
  }
  if (edges.y === 'top') {
    top = between({ value: top + dy, min: inset, max: bottom - minH });
  }
  if (edges.y === 'bottom') {
    bottom = between({
      value: bottom + dy,
      min: top + minH,
      max: box.height - inset,
    });
  }
  return {
    rect: chatLayoutUtils.clampFloatRect({
      rect: { x: left, y: top, w: right - left, h: bottom - top },
      bounds: box,
    }),
    side: null,
  };
}

function moveByKey(
  event: Pick<
    React.KeyboardEvent,
    'key' | 'altKey' | 'shiftKey' | 'preventDefault'
  >,
): void {
  const side = ARROW_SIDES[event.key];
  if (event.altKey && side) {
    event.preventDefault();
    const panel = useChatPanel.getState();
    if (!chatLayoutUtils.dockedNow(panel) || panel.mode !== side) {
      panel.dock(side);
    }
    return;
  }
  const step = ARROW_STEPS[event.key];
  const panel = useChatPanel.getState();
  const card = document.getElementById(chatLayoutUtils.PANEL_ID)?.parentElement;
  if (!step || !card || event.altKey || chatLayoutUtils.dockedNow(panel)) {
    return;
  }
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

function resizeHandlesFor(
  corner: (typeof chatLayoutUtils.FLOAT_CORNERS)[number],
): ResizeHandle[] {
  const x = corner.endsWith('left') ? 'right' : 'left';
  const y = corner.startsWith('top') ? 'bottom' : 'top';
  const diagonal = (x === 'left') === (y === 'top') ? 'nwse' : 'nesw';
  return [
    { x, y, cursor: diagonal },
    { x, y: null, cursor: 'ew' },
    { x: null, y, cursor: 'ns' },
  ];
}

function dragKindOf(target: EventTarget): FloatSession['kind'] | null {
  if (!(target instanceof Element)) return null;
  const handle = target.closest<HTMLElement>('[data-float-resize]');
  if (handle) {
    const edges = RESIZE_HANDLES.find(
      (h) => resizeHandleKey(h) === handle.dataset.floatResize,
    );
    return edges ?? null;
  }
  if (!target.closest('[data-chat-header]')) return null;
  if (isGrip(target)) return 'move';
  return target.closest(NOT_DRAGGABLE) === null ? 'move' : null;
}

function isGrip(target: EventTarget): boolean {
  return (
    target instanceof Element && target.closest('[data-chat-grip]') !== null
  );
}

function resizeHandleKey(handle: ResizeEdges): string {
  return `${handle.y ?? ''}${handle.x ?? ''}`;
}

function listenForCancel(release: () => void): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    release();
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') release();
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', onHidden);
  return () => {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', onHidden);
  };
}

function cardBox(card: HTMLElement): FloatBox {
  const rect = card.getBoundingClientRect();
  return {
    left: rect.left + card.clientLeft,
    top: rect.top + card.clientTop,
    width: card.clientWidth,
    height: card.clientHeight,
  };
}

function between({
  value,
  min,
  max,
}: {
  value: number;
  min: number;
  max: number;
}): number {
  return Math.max(Math.min(value, max), min);
}

function sameRect(a: FloatRect, b: FloatRect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

const NOT_DRAGGABLE =
  'button, a, input, textarea, select, label, [contenteditable], [role="menuitem"], [role="button"], [data-no-drag]';
const MOUSE_THRESHOLD = 4;
const TOUCH_THRESHOLD = 8;
const UNDOCK_DISTANCE = 24;
const ARM_DISTANCE = 24;
const GRAB_MARGIN = 48;
const RUBBER_FACTOR = 0.15;
const RUBBER_MAX = 6;
const KEY_STEP = 16;
const KEY_STEP_LARGE = 64;
const ARROW_SIDES: Record<string, ChatPanelSide | undefined> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
const ARROW_STEPS: Record<string, { x: number; y: number } | undefined> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
const RESIZE_HANDLES: ResizeHandle[] =
  chatLayoutUtils.FLOAT_CORNERS.flatMap(resizeHandlesFor);

export const floatMove = {
  useFloatMove,
  useFloatBounds,
  moveByKey,
  resizeHandlesFor,
  resizeHandleKey,
};

export type FloatDrag = {
  rect: FloatRect;
  side: ChatPanelSide | null;
  undocking: boolean;
  kind: 'move' | 'resize';
};
type FloatSettle = 'magnet' | 'cancel';
type ResizeEdges = {
  x: 'left' | 'right' | null;
  y: 'top' | 'bottom' | null;
};
type ResizeHandle = ResizeEdges & { cursor: 'nwse' | 'nesw' | 'ew' | 'ns' };
type FloatBox = FloatBounds & { left: number; top: number };
type FloatSession = {
  pointerId: number;
  threshold: number;
  kind: 'move' | ResizeHandle;
  floating: boolean;
  active: boolean;
  armed: boolean;
  start: { x: number; y: number };
  box: FloatBox;
  from: FloatRect;
  rect: FloatRect | null;
  side: ChatPanelSide | null;
  cleanup: () => void;
};
