import type { ToasterProps } from 'sonner';

import type { ChatPanelSide, FloatRect } from './chat-panel-open';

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

function canFloat(viewportWidth: number): boolean {
  return viewportWidth >= FLOAT_MIN_VIEWPORT;
}

function clampFloatRect({
  rect,
  card,
}: {
  rect: FloatRect;
  card: { width: number; height: number };
}): FloatRect {
  const w = Math.min(
    Math.max(rect.w, FLOAT_MIN_WIDTH),
    FLOAT_MAX_WIDTH,
    card.width,
  );
  const h = Math.min(Math.max(rect.h, FLOAT_MIN_HEIGHT), card.height);
  return {
    x: Math.round(Math.max(Math.min(rect.x, card.width - w), 0)),
    y: Math.round(Math.max(Math.min(rect.y, card.height - h), 0)),
    w: Math.round(w),
    h: Math.round(h),
  };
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
    case 'floating':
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
  const max = Math.min(DOCK_MAX_WIDTH, cardWidth - PAGE_COMFORT_WIDTH);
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
const FLOAT_MIN_VIEWPORT = 1024;
const DOCK_ZONE_WIDTH = 80;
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
  clampFloatRect,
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
  FLOAT_DEFAULT_WIDTH,
  FLOAT_DEFAULT_HEIGHT,
  FLOAT_INSET,
  DOCK_ZONE_WIDTH,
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
type ToastPlacement = {
  position: NonNullable<ToasterProps['position']>;
  offset: ToasterProps['offset'];
};
