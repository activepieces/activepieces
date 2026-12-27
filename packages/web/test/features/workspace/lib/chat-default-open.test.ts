// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { authenticationSession } from '@/lib/authentication-session';

const signIn = (userId: string) => {
  vi.spyOn(authenticationSession, 'getToken').mockReturnValue('token');
  vi.spyOn(authenticationSession, 'getPlatformId').mockReturnValue('p1');
  vi.spyOn(authenticationSession, 'getCurrentUserId').mockReturnValue(userId);
  window.dispatchEvent(new Event('storage'));
};

const visit = (area: 'flows' | 'agents' | 'admin') =>
  chatPanelUtils.applyDefault({
    page: { area, minWidth: area === 'admin' ? 1010 : 740 },
    railOpen: false,
    canAnswer: async () => true,
  });

describe('side chat open by default, remembered per user', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.innerWidth = 2400;
    useChatPanel.setState({
      open: false,
      byDefault: false,
      floating: false,
      floatsLater: false,
    });
  });

  it('docks an auto-opened chat over a saved float and floats again on an explicit open', async () => {
    signIn('alice');
    useChatPanel.setState({ floating: true });
    await visit('flows');
    expect(useChatPanel.getState()).toMatchObject({
      open: true,
      floating: false,
    });
    expect(chatPanelUtils.createStore().getState().floating).toBe(false);
    expect(
      JSON.parse(localStorage.getItem('chat-panel') ?? '{}').floating,
    ).toBe(true);

    useChatPanel.getState().setOpen(false);
    useChatPanel.getState().setOpen(true);
    expect(useChatPanel.getState().floating).toBe(true);
  });

  it('keeps an auto-opened chat open across a page outside every area', async () => {
    signIn('alice');
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(true);

    await chatPanelUtils.applyDefault({
      page: { area: null, minWidth: 0 },
      railOpen: false,
      canAnswer: async () => true,
    });
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(true);
  });

  it('keeps a close in one area to that area and that user', async () => {
    signIn('alice');
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(true);
    useChatPanel.getState().setOpen(false);

    await visit('agents');
    expect(useChatPanel.getState().open).toBe(true);
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(false);

    signIn('bob');
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(true);
  });

  it('counts a close in an area the dock was already open in', async () => {
    signIn('alice');
    await visit('flows');
    await visit('agents');
    useChatPanel.getState().setOpen(false);

    await visit('flows');
    useChatPanel.getState().setOpen(false);
    await visit('admin');
    expect(useChatPanel.getState().open).toBe(false);

    useChatPanel.getState().setOpen(true);
    useChatPanel.getState().setDefaultOpen(false);
    await visit('agents');
    expect(useChatPanel.getState().open).toBe(true);
  });

  it('records a close from the error screen and resets on dock', async () => {
    signIn('alice');
    await visit('flows');
    useChatPanel.getState().closeAfterError();
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(false);

    useChatPanel.getState().dock('right');
    useChatPanel.setState({ open: false, byDefault: false });
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(true);
  });

  it('keeps an auto-opened chat once the user uses it', async () => {
    signIn('alice');
    window.innerWidth = 1366;
    await visit('flows');
    useChatPanel.getState().claim();
    await visit('admin');
    expect(useChatPanel.getState()).toMatchObject({
      open: true,
      byDefault: false,
    });
  });

  it('keeps earlier closes when the user uses the chat before closing it', async () => {
    signIn('alice');
    await visit('flows');
    useChatPanel.getState().setOpen(false);
    await visit('agents');
    useChatPanel.getState().claim();
    useChatPanel.getState().setOpen(false);

    await visit('admin');
    expect(useChatPanel.getState().open).toBe(false);
  });

  it('changes at most once per load when pages do not fit', async () => {
    signIn('alice');
    window.innerWidth = 1366;
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(true);
    await visit('admin');
    expect(useChatPanel.getState().open).toBe(false);
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(false);

    useChatPanel.getState().setOpen(true);
    useChatPanel.getState().setDefaultOpen(false);
    await visit('flows');
    expect(useChatPanel.getState().open).toBe(true);
  });
});
