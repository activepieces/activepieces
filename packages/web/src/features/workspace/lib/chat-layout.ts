import type { ToasterProps } from 'sonner';

import type { ChatPanelSide } from './chat-panel-open';

function widthFor({
  fullPage,
  open,
  mode,
  phone,
  floating,
}: {
  fullPage: boolean;
  open: boolean;
  mode: ChatPanelSide;
  phone: boolean;
  floating: boolean;
}): ChatWidth {
  if (fullPage) {
    return 'full';
  }
  if (!open) {
    return 'closed';
  }
  if (phone) {
    return 'sheet';
  }
  return floating ? 'floating' : mode;
}

function canFloatNow(): boolean {
  return (
    window.innerWidth >= FLOAT_MIN_VIEWPORT_WIDTH &&
    window.innerHeight >= FLOAT_MIN_VIEWPORT_HEIGHT
  );
}

function dockedNow({
  open,
  floating,
}: {
  open: boolean;
  floating: boolean;
}): boolean {
  return open && !(floating && canFloatNow());
}

function clampFloatRect({
  rect,
  bounds,
}: {
  rect: FloatRect;
  bounds: FloatBounds;
}): FloatRect {
  const w = Math.min(
    Math.max(rect.w, FLOAT_MIN_WIDTH),
    FLOAT_MAX_WIDTH,
    bounds.width - FLOAT_INSET * 2,
  );
  const h = Math.min(
    Math.max(rect.h, FLOAT_MIN_HEIGHT),
    bounds.height - FLOAT_INSET * 2,
  );
  return {
    x: Math.round(
      within({ value: rect.x, max: bounds.width - FLOAT_INSET - w }),
    ),
    y: Math.round(
      within({ value: rect.y, max: bounds.height - FLOAT_INSET - h }),
    ),
    w: Math.round(w),
    h: Math.round(h),
  };
}

function within({ value, max }: { value: number; max: number }): number {
  return Math.max(Math.min(value, max), FLOAT_INSET);
}

function floatRectFor({
  anchor,
  size,
  bounds,
}: {
  anchor: FloatAnchor | null;
  size: FloatSize | null;
  bounds: FloatBounds;
}): FloatRect {
  const { corner, dx, dy } = anchor ?? FLOAT_DEFAULT_ANCHOR;
  const { w, h } = clampFloatRect({
    rect: { x: 0, y: 0, ...(size ?? FLOAT_DEFAULT_SIZE) },
    bounds,
  });
  return clampFloatRect({
    rect: {
      x: cornerIsLeft(corner) ? dx : bounds.width - dx - w,
      y: cornerIsTop(corner) ? dy : bounds.height - dy - h,
      w,
      h,
    },
    bounds,
  });
}

function anchorFor({
  rect,
  bounds,
  corner,
}: {
  rect: FloatRect;
  bounds: FloatBounds;
  corner?: FloatCorner;
}): FloatAnchor {
  const left = corner
    ? cornerIsLeft(corner)
    : rect.x + rect.w / 2 < bounds.width / 2;
  const top = corner
    ? cornerIsTop(corner)
    : rect.y + rect.h / 2 < bounds.height / 2;
  return {
    corner: FLOAT_CORNERS[(top ? 0 : 2) + (left ? 0 : 1)],
    dx: Math.round(left ? rect.x : bounds.width - rect.x - rect.w),
    dy: Math.round(top ? rect.y : bounds.height - rect.y - rect.h),
  };
}

function cornerIsLeft(corner: FloatCorner): boolean {
  return corner === 'top-left' || corner === 'bottom-left';
}

function cornerIsTop(corner: FloatCorner): boolean {
  return corner === 'top-left' || corner === 'top-right';
}

function magnetize({
  rect,
  bounds,
}: {
  rect: FloatRect;
  bounds: FloatBounds;
}): FloatRect {
  const snap = ({ value, max }: { value: number; max: number }) => {
    if (value - FLOAT_INSET < FLOAT_MAGNET) return FLOAT_INSET;
    if (max - value < FLOAT_MAGNET) return max;
    return value;
  };
  return clampFloatRect({
    rect: {
      ...rect,
      x: snap({ value: rect.x, max: bounds.width - FLOAT_INSET - rect.w }),
      y: snap({ value: rect.y, max: bounds.height - FLOAT_INSET - rect.h }),
    },
    bounds,
  });
}

function dockIntent({
  current,
  overshoot,
  distance,
}: {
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
  return DOCK_SIDES.find(shows) ?? null;
}

function toastPlacementFor({
  chatWidth,
  floatCorner,
}: {
  chatWidth: ChatWidth | null;
  floatCorner: FloatCorner | null;
}): ToastPlacement {
  switch (chatWidth) {
    case 'full':
      return { position: 'top-center', offset: { top: FULL_TOAST_TOP } };
    case 'sheet':
      return { position: 'top-center', offset: undefined };
    case 'floating':
      return {
        position:
          floatCorner && cornerIsLeft(floatCorner)
            ? 'bottom-right'
            : 'bottom-left',
        offset: undefined,
      };
    case 'right':
      return { position: 'bottom-left', offset: undefined };
    default:
      return { position: 'bottom-right', offset: undefined };
  }
}

function dockWidthFor(width: number): number {
  return Math.round(Math.min(Math.max(width, DOCK_MIN_WIDTH), DOCK_MAX_WIDTH));
}

function sidebarWidth(railOpen: boolean): number {
  return (railOpen ? SIDEBAR_WIDTH_REM : RAIL_WIDTH_REM) * rootFontSize();
}

function cardInnerWidth({
  viewportWidth,
  railOpen,
  chrome = CARD_CHROME,
}: {
  viewportWidth: number;
  railOpen: boolean;
  chrome?: number;
}): number {
  return viewportWidth - sidebarWidth(railOpen) - chrome;
}

function shownDockWidth({
  savedWidth,
  cardWidth,
}: {
  savedWidth: number;
  cardWidth: number;
}): number {
  const max = Math.min(
    DOCK_MAX_WIDTH,
    cardWidth - PAGE_COMFORT_WIDTH,
    cardWidth / 2,
  );
  return Math.round(
    Math.min(
      Math.max(savedWidth, DOCK_MIN_WIDTH),
      Math.max(DOCK_MIN_WIDTH, max),
    ),
  );
}

function overlaysPage({ cardWidth }: { cardWidth: number }): boolean {
  return cardWidth - DOCK_MIN_WIDTH < PAGE_COMFORT_WIDTH;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function rootFontSize(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

const DOCK_MIN_WIDTH = 320;
const DOCK_MAX_WIDTH = 640;
const DOCK_DEFAULT_WIDTH = 372;
const PAGE_COMFORT_WIDTH = 760;
const SIDEBAR_WIDTH_REM = 15.5;
const RAIL_WIDTH_REM = 3;
const CARD_CHROME = 10;
const FLOAT_MIN_WIDTH = 340;
const FLOAT_MAX_WIDTH = 560;
const FLOAT_MIN_HEIGHT = 420;
const FLOAT_DEFAULT_WIDTH = 372;
const FLOAT_DEFAULT_HEIGHT = 642;
const FLOAT_INSET = 16;
const FLOAT_MAGNET = 24;
const FLOAT_MIN_VIEWPORT_WIDTH = 1024;
const FLOAT_MIN_VIEWPORT_HEIGHT = 480;
const FLOAT_CORNERS = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
] as const;
const FLOAT_DEFAULT_ANCHOR: FloatAnchor = {
  corner: 'bottom-right',
  dx: FLOAT_INSET,
  dy: FLOAT_INSET,
};
const FLOAT_DEFAULT_SIZE: FloatSize = {
  w: FLOAT_DEFAULT_WIDTH,
  h: FLOAT_DEFAULT_HEIGHT,
};
const DOCK_SIDES: ChatPanelSide[] = ['left', 'right'];
const DOCK_SHOW_OVERSHOOT = 32;
const DOCK_KEEP_OVERSHOOT = 12;
const DOCK_SHOW_DISTANCE = 24;
const DOCK_KEEP_DISTANCE = 48;
const PANEL_ID = 'ap-chat-panel';
const SHELL_HEADER_HEIGHT = 52;
const FULL_PAGE_TOAST_GAP = 68;
const FULL_TOAST_TOP = SHELL_HEADER_HEIGHT + FULL_PAGE_TOAST_GAP;
const TOAST_CARD_INSET = 16;
const PAGE_CARD_SELECTOR = '[data-page-card]';

const EASE_OUT: CubicBezier = [0.23, 1, 0.32, 1];
const EASE_MOVE: CubicBezier = [0.16, 1, 0.3, 1];

const MOTION = {
  easeOut: EASE_OUT,
  easeOutCss: cssBezier(EASE_OUT),
  easeMoveCss: cssBezier(EASE_MOVE),
  micro: 0.1,
  fast: 0.12,
  base: 0.16,
  move: 0.2,
  open: 0.16,
  close: 0.13,
  sheet: 0.2,
  highlightMax: 0.6,
};

function cssBezier([x1, y1, x2, y2]: CubicBezier): string {
  return `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`;
}

function motionCssVars(): Record<string, string> {
  const ms = (seconds: number) => `${Math.round(seconds * 1000)}ms`;
  return {
    '--ease-ap-out': MOTION.easeOutCss,
    '--ease-ap-move': MOTION.easeMoveCss,
    '--dur-micro': ms(MOTION.micro),
    '--dur-fast': ms(MOTION.fast),
    '--dur-base': ms(MOTION.base),
    '--dur-move': ms(MOTION.move),
    '--dur-open': ms(MOTION.open),
    '--dur-close': ms(MOTION.close),
    '--dur-sheet': ms(MOTION.sheet),
  };
}

function applyMotionVars({ root }: { root: HTMLElement }): void {
  for (const [name, value] of Object.entries(motionCssVars())) {
    root.style.setProperty(name, value);
  }
}

const chatLayoutUtils = {
  widthFor,
  canFloatNow,
  dockedNow,
  clampFloatRect,
  floatRectFor,
  anchorFor,
  magnetize,
  dockIntent,
  dockWidthFor,
  cardInnerWidth,
  shownDockWidth,
  overlaysPage,
  prefersReducedMotion,
  toastPlacementFor,
  PAGE_CARD_SELECTOR,
  motionCssVars,
  applyMotionVars,
  DOCK_MIN_WIDTH,
  DOCK_MAX_WIDTH,
  DOCK_DEFAULT_WIDTH,
  FLOAT_MIN_WIDTH,
  FLOAT_MAX_WIDTH,
  FLOAT_MIN_HEIGHT,
  FLOAT_INSET,
  FLOAT_CORNERS,
  PANEL_ID,
};

export { chatLayoutUtils, MOTION };

type CubicBezier = [number, number, number, number];

export type ChatWidth =
  | ChatPanelSide
  | 'floating'
  | 'sheet'
  | 'full'
  | 'closed';
export type FloatRect = { x: number; y: number; w: number; h: number };
export type FloatCorner = (typeof FLOAT_CORNERS)[number];
export type FloatAnchor = { corner: FloatCorner; dx: number; dy: number };
export type FloatSize = { w: number; h: number };
export type FloatBounds = { width: number; height: number };
type ToastPlacement = {
  position: NonNullable<ToasterProps['position']>;
  offset: ToasterProps['offset'];
};
