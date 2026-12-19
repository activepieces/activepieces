// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ChatNavTarget,
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { layoutMove } from '@/features/workspace/lib/layout-move';

vi.mock('i18next', () => ({ t: (key: string) => key }));

function bind({ fullPage }: { fullPage: boolean }) {
  const navigations: ChatNavTarget[] = [];
  const unbind = chatPanelUtils.bindRouter({
    navigate: (target) => navigations.push(target),
    location: () => ({
      pathname: fullPage ? '/chat' : '/projects/p1/automations',
      search: '',
      hash: '',
      state: null,
    }),
    isFullPage: () => fullPage,
  });
  return { navigations, unbind };
}

function leaveFullPage({ navigations }: { navigations: ChatNavTarget[] }) {
  layoutMove.run({
    waitForRoute: true,
    update: () => {
      useChatPanel.getState().dock('right');
      navigations.push({ to: '/flows', replace: false });
    },
  });
}

function stubViewTransitions() {
  const skipTransition = vi.fn();
  const start = vi.fn((update: () => Promise<void> | void) => {
    const done = Promise.resolve(update());
    return { finished: done.then(() => undefined), skipTransition };
  });
  Object.defineProperty(document, 'startViewTransition', {
    value: start,
    configurable: true,
  });
  return start;
}

describe('dock and full page moves', () => {
  beforeEach(() => {
    window.innerWidth = 1280;
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({ matches: false }),
      configurable: true,
    });
    useChatPanel.setState({
      open: true,
      mode: 'left',
      conversationId: null,
      lastPage: '/flows',
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  it('switches at once when the browser has no View Transitions', () => {
    const collapsing = bind({ fullPage: true });
    leaveFullPage(collapsing);
    collapsing.unbind();

    expect(collapsing.navigations).toEqual([{ to: '/flows', replace: false }]);
    expect(useChatPanel.getState()).toMatchObject({
      open: true,
      mode: 'right',
    });
  });

  it('runs a full page move inside a View Transition when there is one', async () => {
    const start = stubViewTransitions();

    const collapsing = bind({ fullPage: true });
    leaveFullPage(collapsing);
    expect(document.documentElement.dataset.chatMove).toBe('');
    chatPanelUtils.routeCommitted();
    await start.mock.results[0].value.finished;
    collapsing.unbind();

    expect(start).toHaveBeenCalledTimes(1);
    expect(collapsing.navigations).toEqual([{ to: '/flows', replace: false }]);
    expect(useChatPanel.getState().mode).toBe('right');
    expect(document.documentElement.dataset.chatMove).toBeUndefined();
  });

  it('marks an open and a close so each gets its own timing', async () => {
    const start = stubViewTransitions();
    useChatPanel.setState({ open: false });

    useChatPanel.getState().setOpen(true);
    expect(document.documentElement.dataset.chatMove).toBe('open');
    await start.mock.results[0].value.finished;

    useChatPanel.getState().setOpen(false);
    expect(document.documentElement.dataset.chatMove).toBe('close');
    await start.mock.results[1].value.finished;

    expect(document.documentElement.dataset.chatMove).toBeUndefined();
  });

  it('marks a floating open and close apart from docked ones', async () => {
    const start = stubViewTransitions();
    window.innerHeight = 900;
    useChatPanel.setState({ open: false, floating: true });

    useChatPanel.getState().setOpen(true);
    expect(document.documentElement.dataset.chatMove).toBe('float-open');
    await start.mock.results[0].value.finished;

    useChatPanel.getState().setOpen(false);
    expect(document.documentElement.dataset.chatMove).toBe('float-close');
    await start.mock.results[1].value.finished;
  });
});
