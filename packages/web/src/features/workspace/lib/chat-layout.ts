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

function canFloat(): boolean {
  const card = document
    .getElementById(PANEL_ID)
    ?.parentElement?.getBoundingClientRect();
  const width = card?.width ?? window.innerWidth;
  const height =
    card?.height ?? window.innerHeight - SHELL_HEADER_HEIGHT - DOCK_INSET_Y;
  const chrome = FLOAT_INSET * 2 + CARD_BORDER * 2;
  return (
    window.innerWidth >= FLOAT_MIN_VIEWPORT_WIDTH &&
    width >= FLOAT_MIN_WIDTH + chrome &&
    height >= FLOAT_MIN_HEIGHT + chrome
  );
}

function isDocked({
  open,
  floating,
}: {
  open: boolean;
  floating: boolean;
}): boolean {
  return open && !(floating && canFloat());
}

function clampFloatRect({
  rect,
  bounds,
  keep,
}: {
  rect: FloatRect;
  bounds: FloatBounds;
  keep?: FloatCorner;
}): FloatRect {
  const right = Math.min(rect.x + rect.w, bounds.width - FLOAT_INSET);
  const bottom = Math.min(rect.y + rect.h, bounds.height - FLOAT_INSET);
  const left = Math.max(rect.x, FLOAT_INSET);
  const top = Math.max(rect.y, FLOAT_INSET);
  const roomW = !keep
    ? bounds.width - FLOAT_INSET * 2
    : cornerIsLeft(keep)
    ? bounds.width - FLOAT_INSET - left
    : right - FLOAT_INSET;
  const roomH = !keep
    ? bounds.height - FLOAT_INSET * 2
    : cornerIsTop(keep)
    ? bounds.height - FLOAT_INSET - top
    : bottom - FLOAT_INSET;
  const w = Math.min(Math.max(rect.w, FLOAT_MIN_WIDTH), FLOAT_MAX_WIDTH, roomW);
  const h = Math.min(Math.max(rect.h, FLOAT_MIN_HEIGHT), roomH);
  const x = keep && !cornerIsLeft(keep) ? right - w : rect.x;
  const y = keep && !cornerIsTop(keep) ? bottom - h : rect.y;
  return {
    x: Math.round(
      Math.max(Math.min(x, bounds.width - FLOAT_INSET - w), FLOAT_INSET),
    ),
    y: Math.round(
      Math.max(Math.min(y, bounds.height - FLOAT_INSET - h), FLOAT_INSET),
    ),
    w: Math.round(w),
    h: Math.round(h),
  };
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
  const { w, h } = size ?? FLOAT_DEFAULT_SIZE;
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
  return corner.endsWith('left');
}

function cornerIsTop(corner: FloatCorner): boolean {
  return corner.startsWith('top');
}

function toastPlacementFor(
  chatWidth: ChatWidth | null,
  cardLeft: number | null = null,
): ToastPlacement {
  switch (chatWidth) {
    case 'full':
      return { position: 'top-center', offset: { top: FULL_TOAST_TOP } };
    case 'sheet':
      return { position: 'top-center', offset: undefined };
    case 'right':
      return {
        position: 'bottom-left',
        offset:
          cardLeft === null ? undefined : { left: cardLeft + TOAST_CARD_INSET },
      };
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

function dragOutcome({
  rawWidth,
  cardWidth,
}: {
  rawWidth: number;
  cardWidth: number;
}): DockDrag {
  return {
    width: shownDockWidth({ savedWidth: rawWidth, cardWidth }),
    overshoot: Math.round(
      Math.min(Math.max(DOCK_MIN_WIDTH - rawWidth, 0), CLOSE_SNAP_WIDTH * 2) /
        2,
    ),
    closes: rawWidth < DOCK_MIN_WIDTH - CLOSE_SNAP_WIDTH,
  };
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
const CLOSE_SNAP_WIDTH = 72;
const PAGE_COMFORT_WIDTH = 760;
const SIDEBAR_WIDTH_REM = 15.5;
const RAIL_WIDTH_REM = 3;
const CARD_CHROME = 10;
const BUILDER_CARD_CHROME = 14;
const CARD_BORDER = 1;
const DOCK_INSET_Y = 12;
const FLOAT_MIN_WIDTH = 340;
const FLOAT_MAX_WIDTH = 560;
const FLOAT_MIN_HEIGHT = 420;
const FLOAT_DEFAULT_WIDTH = 372;
const FLOAT_DEFAULT_HEIGHT = 642;
const FLOAT_INSET = 16;
const FLOAT_MIN_VIEWPORT_WIDTH = 1024;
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
  canFloat,
  isDocked,
  clampFloatRect,
  floatRectFor,
  anchorFor,
  cornerIsLeft,
  dockWidthFor,
  cardInnerWidth,
  shownDockWidth,
  dragOutcome,
  overlaysPage,
  prefersReducedMotion,
  toastPlacementFor,
  PAGE_CARD_SELECTOR,
  motionCssVars,
  applyMotionVars,
  DOCK_MIN_WIDTH,
  DOCK_MAX_WIDTH,
  DOCK_DEFAULT_WIDTH,
  BUILDER_CARD_CHROME,
  FLOAT_MIN_WIDTH,
  FLOAT_MAX_WIDTH,
  FLOAT_MIN_HEIGHT,
  FLOAT_INSET,
  FLOAT_CORNERS,
  FLOAT_DEFAULT_ANCHOR,
  DOCK_SIDES,
  PANEL_ID,
};

export { chatLayoutUtils, MOTION };

type CubicBezier = [number, number, number, number];

export type DockDrag = { width: number; overshoot: number; closes: boolean };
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
