import { isObject } from '@activepieces/core-utils';

import type { RouteHandle } from '@/lib/shell-handle';

import { chatLayoutUtils } from './chat-layout';

function pageFor({
  pathname,
  handle,
}: {
  pathname: string;
  handle: RouteHandle;
}): ChatPage {
  const area = areaFor({ pathname, handle });
  const segment = pathname.replace(/^\/projects\/[^/]+/, '').split('/')[1];
  const pageMin = area === 'builder' ? undefined : SEGMENT_MIN_WIDTH[segment];
  return { area, minWidth: pageMin ?? (area ? PAGE_MIN_WIDTH[area] : 0) };
}

function areaFor({
  pathname,
  handle,
}: {
  pathname: string;
  handle: RouteHandle;
}): ChatArea | null {
  if (handle.chat === 'full' || handle.redirectOnly === true) return null;
  if (handle.shell === 'builder') return 'builder';
  if (handle.shell === 'platform') return 'admin';
  const segment = pathname.replace(/^\/projects\/[^/]+/, '').split('/')[1];
  return AREA_BY_SEGMENT[segment] ?? 'other';
}

function opensByDefault({
  page: { area, minWidth },
  closedIn,
  canAnswer,
  viewportWidth,
  railOpen,
  dockWidth,
}: {
  page: ChatPage;
  closedIn: ChatArea[];
  canAnswer: boolean;
  viewportWidth: number;
  railOpen: boolean;
  dockWidth: number;
}): boolean {
  if (area === null || !canAnswer) return false;
  if (closedIn.includes(area) || closedIn.length >= CLOSES_TO_STOP) {
    return false;
  }
  const cardWidth = chatLayoutUtils.cardInnerWidth({
    viewportWidth,
    railOpen,
    chrome:
      area === 'builder' ? chatLayoutUtils.BUILDER_CARD_CHROME : undefined,
  });
  const shownDock = chatLayoutUtils.shownDockWidth({
    savedWidth: dockWidth,
    cardWidth,
  });
  return cardWidth - shownDock >= minWidth;
}

function parseClosedIn(value: unknown): ChatArea[] {
  if (!isObject(value) || !Array.isArray(value.closedIn)) return [];
  return value.closedIn.filter((area): area is ChatArea =>
    AREAS.includes(area),
  );
}

const AREAS: unknown[] = [
  'flows',
  'builder',
  'agents',
  'tables',
  'admin',
  'other',
];
const CLOSES_TO_STOP = 2;

const AREA_BY_SEGMENT: Record<string, ChatArea | undefined> = {
  automations: 'flows',
  flows: 'flows',
  runs: 'flows',
  agents: 'agents',
  tables: 'tables',
};

const PAGE_MIN_WIDTH: Record<ChatArea, number> = {
  flows: 740,
  builder: 845,
  agents: 740,
  tables: 850,
  admin: 1010,
  other: 850,
};

const SEGMENT_MIN_WIDTH: Record<string, number | undefined> = {
  connections: 930,
  runs: 790,
};

export const chatAutoOpen = { pageFor, opensByDefault, parseClosedIn };

export type ChatArea =
  | 'flows'
  | 'builder'
  | 'agents'
  | 'tables'
  | 'admin'
  | 'other';

export type ChatPage = { area: ChatArea | null; minWidth: number };
