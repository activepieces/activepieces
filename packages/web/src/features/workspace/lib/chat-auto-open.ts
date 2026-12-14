import { isObject } from '@activepieces/core-utils';

import type { RouteHandle } from '@/lib/shell-handle';

import { chatLayoutUtils } from './chat-layout';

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
  area,
  closedIn,
  canAnswer,
  viewportWidth,
  railOpen,
  dockWidth,
}: {
  area: ChatArea | null;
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
  return cardWidth - shownDock >= PAGE_MIN_WIDTH[area];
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
  flows: 1210,
  builder: 920,
  agents: 970,
  tables: 1210,
  admin: 1010,
  other: 1010,
};

export const chatAutoOpen = { areaFor, opensByDefault, parseClosedIn };

export type ChatArea =
  | 'flows'
  | 'builder'
  | 'agents'
  | 'tables'
  | 'admin'
  | 'other';
