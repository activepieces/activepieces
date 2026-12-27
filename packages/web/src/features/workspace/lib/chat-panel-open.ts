import { isNil, isObject, tryCatch } from '@activepieces/core-utils';
import { t } from 'i18next';
import { create } from 'zustand';

import { composerCarry } from '@/features/chat/lib/composer-carry';
import { keepComposerFocus } from '@/features/chat/lib/keep-composer-focus';
import { authenticationSession } from '@/lib/authentication-session';
import { CHAT_ROUTE } from '@/lib/route-utils';
import { safeStorage } from '@/lib/safe-storage';
import { parseHandle } from '@/lib/shell-handle';

import { ChatArea, ChatPage, chatAutoOpen } from './chat-auto-open';
import { FloatAnchor, FloatSize, chatLayoutUtils } from './chat-layout';
import { LayoutMotion, layoutMove } from './layout-move';
import { windowSizeHooks } from './window-size-hooks';

function bindRouter(next: ChatRouter): () => void {
  router = next;
  return () => {
    if (router === next) router = null;
  };
}

function routeFor(conversationId: string | null): string {
  return conversationId ? `${CHAT_ROUTE}/${conversationId}` : CHAT_ROUTE;
}

function useChatRoute(): string {
  return routeFor(useChatPanel((s) => s.conversationId));
}

function isFullPage(): boolean {
  return router?.isFullPage() ?? false;
}

function isSheetEntry(state: unknown): boolean {
  return isObject(state) && state[SHEET_STATE] === true;
}

function openBeside({
  route,
  push,
  name,
}: {
  route: string;
  push: boolean;
  name: string;
}): boolean {
  const current = router;
  if (!current) return false;
  const { pathname, search, hash } = current.location();
  const page = route.split('#')[0];
  if (`${pathname}${search}` === page) return true;
  const panel = useChatPanel.getState();
  const behind =
    hash === SHEET_HASH || (current.isFullPage() && windowSizeHooks.isPhone());
  const show = () => {
    keepComposerFocus.keep();
    if (current.isFullPage()) place(panel.floating ? 'floating' : panel.mode);
    const ownsSheet =
      behind && (push || isSheetEntry(current.location().state));
    if (ownsSheet) {
      current.navigate({ to: page, replace: !push });
    }
    current.navigate({
      to: behind ? `${page}${SHEET_HASH}` : route,
      replace: !push && !ownsSheet,
      ...(behind && { state: { [SHEET_STATE]: ownsSheet } }),
    });
  };
  if (current.isFullPage()) {
    layoutMove.run({ waitForRoute: true, update: show });
  } else {
    show();
  }
  panel.announce(
    behind
      ? t('Opened {name} behind the chat.', { name })
      : !chatLayoutUtils.isDocked({ open: true, floating: panel.floating })
      ? t('Opened {name}.', { name })
      : t('Opened {name} beside the chat.', { name }),
  );
  return true;
}

function openMotion({
  open,
  floats,
}: {
  open: boolean;
  floats: boolean;
}): LayoutMotion {
  if (floats) return open ? 'float-open' : 'float-close';
  return open ? 'open' : 'close';
}

function place(target: ChatPlace): void {
  const panel = useChatPanel.getState();
  if (target === 'floating') panel.float();
  else panel.dock(target);
}

function startNewChat(): void {
  const panel = useChatPanel.getState();
  panel.newChat();
  if (router?.isFullPage()) {
    showOnFullPage(null);
    return;
  }
  panel.setOpen(true);
}

function showOnFullPage(conversationId: string | null): void {
  const current = router;
  if (!current?.isFullPage()) return;
  current.navigate({ to: routeFor(conversationId), replace: true });
}

function followRouter(target: FollowableRouter): () => void {
  syncWithRoute(target.state);
  return target.subscribe(syncWithRoute);
}

function syncWithRoute({ location, matches }: ChatRouteState): void {
  const handle = matches
    .map((match) => parseHandle(match.route.handle))
    .findLast((parsed) => parsed !== null);
  if (isNil(handle) || handle.redirectOnly === true) return;
  const panel = useChatPanel.getState();
  if (handle.chat !== 'full') {
    panel.setLastPage(`${location.pathname}${location.search}`);
    return;
  }
  const urlId =
    matches.findLast((match) => match.params.conversationId !== undefined)
      ?.params.conversationId ?? null;
  if (urlId !== null) panel.showConversation(urlId);
}

function createChatPanelStore() {
  return create<ChatPanelState>(initChatPanel);
}

function readSaved(): SavedChatPanel {
  const prefs = safeStorage.readJson({ area: 'local', key: STORAGE_KEY });
  const view = safeStorage.readJson({ area: 'session', key: TAB_VIEW_KEY });
  const open = isObject(view) && view.open === true;
  const byDefault = isObject(view) && view.byDefault === true;
  const floatsLater = isObject(view) && view.floatsLater === true;
  if (!isObject(prefs)) return { ...DEFAULTS, open, byDefault };
  return {
    open,
    byDefault,
    floatsLater: floatsLater && prefs.floating === true,
    mode: prefs.side === 'left' ? 'left' : 'right',
    dockWidth:
      typeof prefs.dockWidth === 'number'
        ? chatLayoutUtils.dockWidthFor(prefs.dockWidth)
        : DEFAULTS.dockWidth,
    floating: prefs.floating === true && !floatsLater,
    floatAnchor: readFloatAnchor(prefs.floatAnchor),
    floatSize: readFloatSize(prefs.floatSize),
  };
}

function readFloatAnchor(value: unknown): FloatAnchor | null {
  if (!isObject(value)) return null;
  const { corner, dx, dy } = value;
  const known = chatLayoutUtils.FLOAT_CORNERS.find((c) => c === corner);
  if (!known || !isOffset(dx) || !isOffset(dy)) return null;
  return { corner: known, dx, dy };
}

function readFloatSize(value: unknown): FloatSize | null {
  if (!isObject(value)) return null;
  const { w, h } = value;
  if (!isOffset(w) || !isOffset(h)) return null;
  return {
    w: Math.min(
      Math.max(w, chatLayoutUtils.FLOAT_MIN_WIDTH),
      chatLayoutUtils.FLOAT_MAX_WIDTH,
    ),
    h: Math.max(h, chatLayoutUtils.FLOAT_MIN_HEIGHT),
  };
}

function isOffset(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function save({
  open,
  byDefault,
  floatsLater,
  mode,
  dockWidth,
  floating,
  floatAnchor,
  floatSize,
}: SavedChatPanel) {
  safeStorage.writeJson({
    area: 'local',
    key: STORAGE_KEY,
    value: {
      side: mode,
      dockWidth,
      floating: floating || floatsLater,
      floatAnchor,
      floatSize,
    },
  });
  safeStorage.writeJson({
    area: 'session',
    key: TAB_VIEW_KEY,
    value: { open, byDefault, floatsLater },
  });
}

function readConversationId(): string | null {
  const owner = sessionOwner();
  if (isNil(owner)) return null;
  const tabKey = keyFor({ base: TAB_CONVERSATION_KEY, owner });
  const tab = safeStorage.read({ area: 'session', key: tabKey });
  if (tab !== null) return tab || null;
  const seeded = safeStorage.read({
    area: 'local',
    key: keyFor({ base: LAST_CONVERSATION_KEY, owner }),
  });
  safeStorage.write({ area: 'session', key: tabKey, value: seeded ?? '' });
  return seeded;
}

function saveConversationId(conversationId: string | null) {
  const owner = sessionOwner();
  if (isNil(owner)) return;
  safeStorage.write({
    area: 'session',
    key: keyFor({ base: TAB_CONVERSATION_KEY, owner }),
    value: conversationId ?? '',
  });
  if (conversationId) {
    safeStorage.write({
      area: 'local',
      key: keyFor({ base: LAST_CONVERSATION_KEY, owner }),
      value: conversationId,
    });
  }
}

function forgetConversation(conversationId: string): void {
  const owner = sessionOwner();
  if (isNil(owner)) return;
  const tabKey = keyFor({ base: TAB_CONVERSATION_KEY, owner });
  if (safeStorage.read({ area: 'session', key: tabKey }) === conversationId) {
    safeStorage.write({ area: 'session', key: tabKey, value: '' });
  }
  const lastKey = keyFor({ base: LAST_CONVERSATION_KEY, owner });
  if (safeStorage.read({ area: 'local', key: lastKey }) === conversationId) {
    safeStorage.remove({ area: 'local', key: lastKey });
  }
}

function sessionOwner(): string | null {
  const userId = authenticationSession.getCurrentUserId();
  if (isNil(userId)) return null;
  const platformId = authenticationSession.getPlatformId() ?? 'none';
  return `${platformId}:${userId}`;
}

function keyFor({ base, owner }: { base: string; owner: string }): string {
  return `${base}:${owner}`;
}

function userKey(base: string): string | null {
  const owner = sessionOwner();
  return isNil(owner) ? null : keyFor({ base, owner });
}

function readClosedIn(owner: string): ChatArea[] {
  return chatAutoOpen.parseClosedIn(
    safeStorage.readJson({
      area: 'local',
      key: keyFor({ base: CLOSED_IN_KEY, owner }),
    }),
  );
}

function writeClosedIn(change: (closedIn: ChatArea[]) => ChatArea[]): void {
  const owner = sessionOwner();
  if (isNil(owner)) return;
  safeStorage.writeJson({
    area: 'local',
    key: keyFor({ base: CLOSED_IN_KEY, owner }),
    value: { closedIn: change(readClosedIn(owner)) },
  });
}

async function applyDefault({
  page,
  railOpen,
  canAnswer,
}: {
  page: ChatPage;
  railOpen: boolean;
  canAnswer: () => Promise<boolean>;
}): Promise<void> {
  currentArea = page.area;
  const attempt = ++defaultAttempt;
  if (page.area === null) return;
  if (windowSizeHooks.isPhone() || userOpened()) return;
  const answers = await tryCatch(canAnswer);
  const owner = sessionOwner();
  if (attempt !== defaultAttempt || isNil(owner) || userOpened()) return;
  if (layerOpen()) return;
  const panel = useChatPanel.getState();
  const open = chatAutoOpen.opensByDefault({
    page,
    closedIn: readClosedIn(owner),
    canAnswer: answers.data === true,
    viewportWidth: window.innerWidth,
    railOpen,
    dockWidth: panel.dockWidth,
  });
  if (open === panel.open || (open && autoClosedThisLoad)) return;
  if (!open) autoClosedThisLoad = true;
  panel.setDefaultOpen(open);
  if (open && !announcedThisLoad) {
    announcedThisLoad = true;
    panel.announce(t('Chat opened beside the page.'));
  }
}

function userOpens(): void {
  autoClosedThisLoad = false;
  writeClosedIn(() => []);
}

function recordClose(): void {
  if (!windowSizeHooks.isPhone()) writeClosedIn(withCurrentArea);
}

function userOpened(): boolean {
  const { open, byDefault } = useChatPanel.getState();
  return open && !byDefault;
}

function layerOpen(): boolean {
  return Array.from(document.querySelectorAll(LAYER_SELECTOR)).some(
    (layer) =>
      layer.getAttribute('data-state') !== 'closed' &&
      layer.closest(`#${chatLayoutUtils.PANEL_ID}`) === null,
  );
}

function withCurrentArea(closedIn: ChatArea[]): ChatArea[] {
  const area = currentArea;
  return area === null || closedIn.includes(area)
    ? closedIn
    : [...closedIn, area];
}

function readAutoFollow(): boolean {
  return safeStorage.read({ area: 'local', key: AUTO_FOLLOW_KEY }) !== 'false';
}

function readLastPage(): string | null {
  const owner = sessionOwner();
  if (isNil(owner)) return null;
  return safeStorage.read({
    area: 'session',
    key: keyFor({ base: TAB_LAST_PAGE_KEY, owner }),
  });
}

function syncWithSession(): void {
  const owner = sessionOwner();
  const previous = useChatPanel.getState().owner;
  if (owner === previous) return;
  autoClosedThisLoad = false;
  if (!isNil(previous) && isNil(authenticationSession.getToken())) {
    safeStorage.remove({
      area: 'session',
      key: keyFor({ base: TAB_CONVERSATION_KEY, owner: previous }),
    });
    safeStorage.remove({
      area: 'session',
      key: keyFor({ base: TAB_LAST_PAGE_KEY, owner: previous }),
    });
  }
  useChatPanel.setState((state) => ({
    owner,
    conversationId: readConversationId(),
    lastPage: readLastPage(),
    newChatToken: state.newChatToken + 1,
    pendingPrompt: undefined,
    ...(isNil(previous) ? {} : { open: false, byDefault: false }),
  }));
  if (!isNil(previous)) save(useChatPanel.getState());
}

let router: ChatRouter | null = null;
let currentArea: ChatArea | null = null;
let defaultAttempt = 0;
let autoClosedThisLoad = false;
let announcedThisLoad = false;

const STORAGE_KEY = 'chat-panel';
const TAB_VIEW_KEY = 'chat:view';
const TAB_CONVERSATION_KEY = 'chat:conv';
const LAST_CONVERSATION_KEY = 'chat:last-conv';
const TAB_LAST_PAGE_KEY = 'chat:last-page';
const AUTO_FOLLOW_KEY = 'chat:auto-follow';
const CLOSED_IN_KEY = 'chat:closed-in';
const LAYER_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"]';
const SHEET_HASH = '#chat';
const SHEET_STATE = 'chatSheet';

const DEFAULTS: SavedChatPanel = {
  open: false,
  byDefault: false,
  floatsLater: false,
  mode: 'right',
  dockWidth: chatLayoutUtils.DOCK_DEFAULT_WIDTH,
  floating: false,
  floatAnchor: null,
  floatSize: null,
};

const initChatPanel = (
  set: SetChatPanel,
  get: () => ChatPanelState,
): ChatPanelState => {
  const update = (patch: Partial<SavedChatPanel>) => {
    set(patch);
    save(get());
  };
  const show = (open: boolean) =>
    layoutMove.run({
      waitForRoute: false,
      motion: openMotion({
        open,
        floats:
          (get().floating || (open && get().floatsLater)) &&
          chatLayoutUtils.canFloat(),
      }),
      update: () =>
        update({
          open,
          byDefault: false,
          floating: get().floating || (open && get().floatsLater),
          floatsLater: !open && get().floatsLater,
        }),
    });
  const setConversation = (
    patch: Pick<ChatPanelState, 'conversationId'> &
      Partial<Pick<ChatPanelState, 'newChatToken' | 'pendingPrompt'>>,
  ) => {
    if (patch.newChatToken !== undefined) composerCarry.carryQueued();
    set(patch);
    saveConversationId(patch.conversationId);
  };
  return {
    ...readSaved(),
    owner: sessionOwner(),
    conversationId: readConversationId(),
    lastPage: readLastPage(),
    autoFollow: readAutoFollow(),
    panelMounted: false,
    docks: 0,
    dockPreview: null,
    gateOpen: false,
    announcement: null,
    newChatToken: 0,
    pendingPrompt: undefined,
    setOpen: (open) => {
      if (open === get().open) {
        if (open && get().byDefault) update({ byDefault: false });
        return;
      }
      if (open) userOpens();
      else recordClose();
      show(open);
    },
    setDefaultOpen: (open) => {
      const { floating, floatsLater } = get();
      update({
        open,
        byDefault: true,
        floating: open ? false : floating,
        floatsLater: open ? floating || floatsLater : floatsLater,
      });
    },
    claim: () => {
      if (!get().open || !get().byDefault) return;
      update({ byDefault: false });
    },
    closeAfterError: () => {
      recordClose();
      show(false);
    },
    dock: (side) => {
      userOpens();
      const state = get();
      const docked = chatLayoutUtils.isDocked(state);
      if (docked && state.mode === side && !router?.isFullPage()) return;
      const floating = state.floating && !chatLayoutUtils.canFloat();
      layoutMove.run({
        waitForRoute: false,
        update: () => {
          set({ docks: get().docks + 1 });
          update({
            open: true,
            byDefault: false,
            floatsLater: false,
            mode: side,
            floating,
          });
        },
      });
      get().announce(
        side === 'left' ? t('Chat docked left') : t('Chat docked right'),
      );
    },
    float: () => {
      userOpens();
      layoutMove.run({
        waitForRoute: false,
        update: () =>
          update({
            open: true,
            byDefault: false,
            floatsLater: false,
            floating: true,
          }),
      });
      get().announce(t('Chat is floating over the page'));
    },
    placeFloat: ({ anchor, size }) => {
      const wasFloating = get().floating;
      update({
        open: true,
        byDefault: false,
        floatsLater: false,
        floating: true,
        floatAnchor: anchor,
        floatSize: size,
      });
      if (!wasFloating) get().announce(t('Chat is floating over the page'));
    },
    previewDock: (dockPreview) => {
      if (dockPreview !== get().dockPreview) set({ dockPreview });
    },
    setDockWidth: (width) =>
      update({ dockWidth: chatLayoutUtils.dockWidthFor(width) }),
    newChat: (prompt) => {
      setConversation({
        conversationId: null,
        newChatToken: get().newChatToken + 1,
        pendingPrompt: prompt,
      });
    },
    conversationCreated: (conversationId) =>
      setConversation({ conversationId, pendingPrompt: undefined }),
    conversationMissing: () => setConversation({ conversationId: null }),
    showConversation: (conversationId) => {
      if (conversationId === get().conversationId) return;
      if (conversationId === null) {
        get().newChat();
        return;
      }
      setConversation({
        conversationId,
        newChatToken: get().newChatToken + 1,
        pendingPrompt: undefined,
      });
    },
    setAutoFollow: (autoFollow) => {
      set({ autoFollow });
      safeStorage.write({
        area: 'local',
        key: AUTO_FOLLOW_KEY,
        value: String(autoFollow),
      });
    },
    setPanelMounted: (panelMounted) => set({ panelMounted }),
    setGateOpen: (gateOpen) => {
      if (gateOpen !== get().gateOpen) set({ gateOpen });
    },
    announce: (text) =>
      set({ announcement: { text, id: (get().announcement?.id ?? 0) + 1 } }),
    setLastPage: (lastPage) => {
      if (lastPage === get().lastPage) return;
      set({ lastPage });
      const owner = sessionOwner();
      if (isNil(owner)) return;
      safeStorage.write({
        area: 'session',
        key: keyFor({ base: TAB_LAST_PAGE_KEY, owner }),
        value: lastPage,
      });
    },
  };
};

export const useChatPanel = createChatPanelStore();

authenticationSession.subscribe(syncWithSession);

export const chatPanelUtils = {
  createStore: createChatPanelStore,
  bindRouter,
  routeFor,
  useChatRoute,
  openBeside,
  isFullPage,
  startNewChat,
  applyDefault,
  userKey,
  showOnFullPage,
  forgetConversation,
  followRouter,
  routeCommitted: layoutMove.routeCommitted,
  SHEET_HASH,
  SHEET_STATE,
  isSheetEntry,
};

export type ChatPanelSide = 'left' | 'right';
type ChatPlace = ChatPanelSide | 'floating';
type ChatRouter = {
  navigate: (target: ChatNavTarget) => void;
  location: () => {
    pathname: string;
    search: string;
    hash: string;
    state: unknown;
  };
  isFullPage: () => boolean;
};

export type ChatNavTarget = {
  to: string;
  replace: boolean;
  state?: Record<string, unknown>;
};

type FollowableRouter = {
  state: ChatRouteState;
  subscribe: (listener: (state: ChatRouteState) => void) => () => void;
};

type ChatRouteState = {
  location: { pathname: string; search: string };
  matches: {
    params: Record<string, string | undefined>;
    route: { handle?: unknown };
  }[];
};

type SetChatPanel = (patch: Partial<ChatPanelState>) => void;

type SavedChatPanel = {
  open: boolean;
  byDefault: boolean;
  floatsLater: boolean;
  mode: ChatPanelSide;
  dockWidth: number;
  floating: boolean;
  floatAnchor: FloatAnchor | null;
  floatSize: FloatSize | null;
};

type ChatPanelState = SavedChatPanel & {
  owner: string | null;
  conversationId: string | null;
  lastPage: string | null;
  autoFollow: boolean;
  panelMounted: boolean;
  docks: number;
  dockPreview: ChatPanelSide | null;
  gateOpen: boolean;
  announcement: { text: string; id: number } | null;
  newChatToken: number;
  pendingPrompt?: string;
  setOpen: (open: boolean) => void;
  setDefaultOpen: (open: boolean) => void;
  claim: () => void;
  closeAfterError: () => void;
  dock: (side: ChatPanelSide) => void;
  float: () => void;
  placeFloat: (place: { anchor: FloatAnchor; size: FloatSize }) => void;
  previewDock: (side: ChatPanelSide | null) => void;
  setDockWidth: (width: number) => void;
  newChat: (prompt?: string) => void;
  conversationCreated: (conversationId: string) => void;
  conversationMissing: () => void;
  showConversation: (conversationId: string | null) => void;
  setAutoFollow: (autoFollow: boolean) => void;
  setPanelMounted: (panelMounted: boolean) => void;
  setGateOpen: (gateOpen: boolean) => void;
  announce: (text: string) => void;
  setLastPage: (lastPage: string) => void;
};
