import { useCallback } from 'react';
import { matchPath, useLocation, useMatches } from 'react-router-dom';
import { create } from 'zustand';

import { routesThatRequireProjectId } from '@/lib/route-utils';
import { safeStorage } from '@/lib/safe-storage';

import { MOTION, chatLayoutUtils } from './chat-layout';
import { useChatPanel } from './chat-panel-open';
import { layoutMove } from './layout-move';
import { useChatOn } from './use-chat-on';
import { windowSizeHooks } from './window-size-hooks';

const PREFERENCE_KEY = 'primary-rail-collapsed';
const SLIDE_SLACK_MS = 50;
const FOLDED_FOR_CHAT_KEY = 'primary-rail-folded-for-chat';

const AGENT_ROUTES = [
  routesThatRequireProjectId.singleAgent,
  routesThatRequireProjectId.singleAgentRuns,
];

const ROUTES_THAT_HOLD_THE_RAIL_CLOSED = AGENT_ROUTES.flatMap((route) => [
  route,
  `/projects/:projectId${route}`,
]);

function readFlag({ area, key }: { area: 'local' | 'session'; key: string }) {
  return safeStorage.read({ area, key }) === 'true';
}

function readFoldedForChat(): boolean {
  const chat = useChatPanel.getState();
  if (!chat.open) return false;
  const saved = safeStorage.read({ area: 'session', key: FOLDED_FOR_CHAT_KEY });
  return saved === null
    ? desktop() && chatLayoutUtils.isDocked(chat)
    : saved === 'true';
}

function desktop(): boolean {
  return !windowSizeHooks.isPhone();
}

const useRail = create<RailState>(() => ({
  preference: readFlag({ area: 'local', key: PREFERENCE_KEY }),
  foldedForChat: readFoldedForChat(),
  openedOn: null,
}));

function update(patch: Partial<RailState>) {
  useRail.setState(patch);
  const state = useRail.getState();
  safeStorage.write({
    area: 'local',
    key: PREFERENCE_KEY,
    value: String(state.preference),
  });
  safeStorage.write({
    area: 'session',
    key: FOLDED_FOR_CHAT_KEY,
    value: String(state.foldedForChat),
  });
}

function railIsOpen({
  state,
  pathname,
  chatPage,
  chatOn,
}: {
  state: RailState;
  pathname: string;
  chatPage: boolean;
  chatOn: boolean;
}): boolean {
  const routeHoldsItClosed =
    state.openedOn !== pathname &&
    ROUTES_THAT_HOLD_THE_RAIL_CLOSED.some(
      (route) => matchPath(route, pathname) !== null,
    );
  const chatHoldsItClosed = state.foldedForChat && chatOn && !chatPage;
  return !(state.preference || routeHoldsItClosed || chatHoldsItClosed);
}

export function useRailOpen(): boolean {
  const { pathname } = useLocation();
  const chatPage = useMatches().some(({ handle }) => isChatPageHandle(handle));
  const chatOn = useChatOn();
  return useRail((state) => railIsOpen({ state, pathname, chatPage, chatOn }));
}

export function useRailOpenState() {
  const open = useRailOpen();
  const { pathname } = useLocation();

  const onOpenChange = useCallback(
    (next: boolean) => {
      layoutMove.run({
        waitForRoute: false,
        update: () =>
          update({
            preference: !next,
            foldedForChat: false,
            openedOn: pathname,
          }),
      });
    },
    [pathname],
  );

  return { open, onOpenChange };
}

function railOpenNow(): boolean {
  return railIsOpen({
    state: useRail.getState(),
    pathname: window.location.pathname,
    chatPage: false,
    chatOn: true,
  });
}

function foldForDock() {
  if (desktop() && railOpenNow()) {
    update({ foldedForChat: true });
  }
}

let foldedForPreview = false;
let slideTimer = 0;

function slideRail() {
  const root = document.documentElement;
  root.dataset.railSlide = '';
  clearTimeout(slideTimer);
  slideTimer = window.setTimeout(
    () => delete root.dataset.railSlide,
    MOTION.fast * 1000 + SLIDE_SLACK_MS,
  );
}

useChatPanel.subscribe((chat, prev) => {
  if (chat.dockPreview && !prev.dockPreview && desktop() && railOpenNow()) {
    foldedForPreview = true;
    slideRail();
    update({ foldedForChat: true });
  } else if (!chat.dockPreview && prev.dockPreview && foldedForPreview) {
    foldedForPreview = false;
    if (!chatLayoutUtils.isDocked(chat)) {
      slideRail();
      update({ foldedForChat: false });
    }
  }
  if (
    chatLayoutUtils.isDocked(chat) &&
    (!chatLayoutUtils.isDocked(prev) || chat.docks !== prev.docks)
  ) {
    foldForDock();
  } else if (!chat.open && prev.open && useRail.getState().foldedForChat) {
    update({ foldedForChat: false });
  }
});

let wasDesktop = desktop();
let couldFloat = chatLayoutUtils.canFloat();
windowSizeHooks.subscribe(() => {
  const now = desktop();
  const canFloat = chatLayoutUtils.canFloat();
  const chat = useChatPanel.getState();
  const lostFloat = couldFloat && !canFloat && chat.floating;
  if (now && chatLayoutUtils.isDocked(chat) && (!wasDesktop || lostFloat)) {
    foldForDock();
  }
  wasDesktop = now;
  couldFloat = canFloat;
});

function isChatPageHandle(handle: unknown): boolean {
  return (
    typeof handle === 'object' &&
    handle !== null &&
    'chat' in handle &&
    handle.chat === 'full'
  );
}

type RailState = {
  preference: boolean;
  foldedForChat: boolean;
  openedOn: string | null;
};

export const railUtils = { railIsOpen, store: useRail };
