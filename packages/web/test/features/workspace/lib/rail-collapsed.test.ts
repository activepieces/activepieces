// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/features/workspace/lib/use-chat-on', () => ({
  useChatOn: () => true,
}));

import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { railUtils } from '@/features/workspace/lib/rail-collapsed';
import { authenticationSession } from '@/lib/authentication-session';

const pathname = '/projects/p1/flows';
const base = {
  state: {
    preference: false,
    foldedForChat: false,
    openedOn: null,
  },
  pathname,
  chatPage: false,
  chatOn: true,
};

describe('railIsOpen', () => {
  it('is open by default', () => {
    expect(railUtils.railIsOpen(base)).toBe(true);
  });

  it('stays closed while folded for the chat, except on the chat page', () => {
    const state = { ...base.state, foldedForChat: true };
    expect(railUtils.railIsOpen({ ...base, state })).toBe(false);
    expect(railUtils.railIsOpen({ ...base, state, chatPage: true })).toBe(true);
  });

  it('stays open on pages without the chat, like the platform admin', () => {
    const state = { ...base.state, foldedForChat: true };
    expect(
      railUtils.railIsOpen({
        ...base,
        state,
        pathname: '/platform/users',
        chatOn: false,
      }),
    ).toBe(true);
  });

  it('stays closed when the user collapsed it', () => {
    const state = { ...base.state, preference: true };
    expect(railUtils.railIsOpen({ ...base, state })).toBe(false);
  });
});

describe('folding the rail for the dock', () => {
  beforeEach(() => {
    useChatPanel.setState({ open: false, floating: false });
    railUtils.store.setState({
      preference: false,
      foldedForChat: false,
      openedOn: null,
    });
  });

  it('folds when the chat opens by default', () => {
    window.innerWidth = 1440;
    useChatPanel.getState().setDefaultOpen(true);
    expect(railUtils.store.getState().foldedForChat).toBe(true);
  });

  it('keeps the rail open once the user expands it beside the chat', () => {
    window.innerWidth = 1440;
    useChatPanel.getState().setOpen(true);
    vi.spyOn(authenticationSession, 'getCurrentUserId').mockReturnValue('u1');
    vi.spyOn(authenticationSession, 'getPlatformId').mockReturnValue('p1');
    railUtils.store.setState({ foldedForChat: false });
    sessionStorage.setItem('primary-rail-open-with-chat:p1:u1', 'true');
    useChatPanel.getState().setOpen(false);
    useChatPanel.getState().setDefaultOpen(true);
    expect(railUtils.store.getState().foldedForChat).toBe(false);
    expect(railUtils.railOpenWithDock(true)).toBe(true);

    vi.spyOn(authenticationSession, 'getCurrentUserId').mockReturnValue('u2');
    expect(railUtils.railOpenWithDock(true)).toBe(false);
  });

  it.each([800, 1440, 1920])('folds when the chat docks at %ipx', (width) => {
    window.innerWidth = width;
    useChatPanel.getState().setOpen(true);
    expect(railUtils.store.getState().foldedForChat).toBe(true);
    expect(sessionStorage.getItem('primary-rail-folded-for-chat')).toBe('true');
  });

  it('unfolds when the chat closes', () => {
    window.innerWidth = 1440;
    useChatPanel.getState().setOpen(true);
    useChatPanel.getState().setOpen(false);
    expect(railUtils.store.getState().foldedForChat).toBe(false);
  });

  it('leaves phones alone', () => {
    window.innerWidth = 390;
    useChatPanel.getState().setOpen(true);
    expect(railUtils.store.getState().foldedForChat).toBe(false);
  });

  it('folds again when the chat docks on the other side', () => {
    window.innerWidth = 1440;
    useChatPanel.setState({ mode: 'right' });
    useChatPanel.getState().setOpen(true);
    railUtils.store.setState({ foldedForChat: false });
    useChatPanel.getState().dock('left');
    expect(railUtils.store.getState().foldedForChat).toBe(true);
  });

  it('leaves the rail alone when a floating chat opens', () => {
    window.innerWidth = 1440;
    useChatPanel.setState({ floating: true });
    useChatPanel.getState().setOpen(true);
    expect(railUtils.store.getState().foldedForChat).toBe(false);
  });

  it('folds when a saved floating chat shows docked below 1024px', () => {
    window.innerWidth = 1000;
    useChatPanel.setState({ floating: true });
    useChatPanel.getState().setOpen(true);
    expect(railUtils.store.getState().foldedForChat).toBe(true);
  });

  it('folds when the window shrinks under a floating chat', () => {
    window.innerWidth = 1440;
    window.dispatchEvent(new Event('resize'));
    useChatPanel.setState({ floating: true });
    useChatPanel.getState().setOpen(true);
    window.innerWidth = 1000;
    window.dispatchEvent(new Event('resize'));
    expect(railUtils.store.getState().foldedForChat).toBe(true);
  });

  it('keeps the page still when a docked chat starts floating', () => {
    window.innerWidth = 1440;
    useChatPanel.getState().setOpen(true);
    useChatPanel.getState().float();
    expect(railUtils.store.getState().foldedForChat).toBe(true);
    useChatPanel.getState().setOpen(false);
    expect(railUtils.store.getState().foldedForChat).toBe(false);
  });

  it('folds live while a floating chat previews a dock, and unfolds on pull back', () => {
    window.innerWidth = 1440;
    useChatPanel.setState({ floating: true, dockPreview: null });
    useChatPanel.getState().setOpen(true);
    useChatPanel.getState().previewDock('left');
    expect(railUtils.store.getState().foldedForChat).toBe(true);
    expect(document.documentElement.dataset.railSlide).toBe('');
    useChatPanel.getState().previewDock('right');
    expect(railUtils.store.getState().foldedForChat).toBe(true);
    useChatPanel.getState().previewDock(null);
    expect(railUtils.store.getState().foldedForChat).toBe(false);
  });

  it('keeps the rail folded when the previewed dock lands', () => {
    window.innerWidth = 1440;
    useChatPanel.setState({ floating: true, dockPreview: null });
    useChatPanel.getState().setOpen(true);
    useChatPanel.getState().previewDock('left');
    useChatPanel.getState().dock('left');
    useChatPanel.getState().previewDock(null);
    expect(railUtils.store.getState().foldedForChat).toBe(true);
  });

  it('does not unfold a rail the user had already collapsed', () => {
    window.innerWidth = 1440;
    railUtils.store.setState({ preference: true });
    useChatPanel.setState({ floating: true, dockPreview: null });
    useChatPanel.getState().setOpen(true);
    useChatPanel.getState().previewDock('left');
    useChatPanel.getState().previewDock(null);
    expect(railUtils.store.getState()).toMatchObject({
      preference: true,
      foldedForChat: false,
    });
  });
});
