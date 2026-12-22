/**
 * @vitest-environment jsdom
 */
import { TemplateTelemetryEventType } from '@activepieces/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatPanel } from '@/app/components/chat-panel/chat-window';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { authenticationSession } from '@/lib/authentication-session';
import { shellHandles } from '@/lib/shell-handle';

const sendEvent = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/features/workspace/lib/use-chat-on', () => ({
  useChatEnabled: () => true,
  useChatOn: () => true,
}));

vi.mock('@/app/components/chat-panel/follow-along-controller', () => ({
  FollowAlongController: () => null,
}));

vi.mock('@/app/components/chat-panel/chat-chrome', () => ({
  ChatChrome: () => {
    const [draft, setDraft] = useState('');
    const [historyOpen, setHistoryOpen] = useState(false);
    useEffect(() => {
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'h') {
          flushSync(() => setHistoryOpen((open) => !open));
        }
      };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }, []);
    return (
      <>
        {historyOpen && (
          <ul data-chat-rail="">
            <li>
              <button>Old chat</button>
            </li>
          </ul>
        )}
        <textarea
          data-chat-composer=""
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </>
    );
  },
}));

vi.mock('@/features/templates', () => ({
  templatesTelemetryApi: { sendEvent },
  TemplateGallery: ({
    active,
    onShowGallery,
  }: {
    active: boolean;
    onShowGallery: () => void;
  }) => (
    <button data-testid="gallery" aria-pressed={active} onClick={onShowGallery}>
      Browse all
    </button>
  ),
}));

describe('ChatPanel with the template gallery', () => {
  beforeEach(() => {
    window.innerWidth = 1440;
    sendEvent.mockClear();
    useChatPanel.setState({ open: true, mode: 'left' });
    vi.spyOn(authenticationSession, 'getCurrentUserId').mockReturnValue(
      'user-1',
    );
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    HTMLElement.prototype.scrollTo = function scrollTo(options) {
      if (typeof options !== 'object') return;
      this.scrollTop = options.top ?? 0;
      fireEvent.scroll(this);
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the gallery under the full page chat only', async () => {
    const { goTo } = openApp('/chat');
    expect(screen.queryAllByTestId('gallery')).toHaveLength(1);

    await goTo('/automations');
    await screen.findByRole('textbox');
    expect(screen.queryAllByTestId('gallery')).toHaveLength(0);

    window.innerWidth = 390;
    fireEvent(window, new Event('resize'));
    await goTo('/automations#chat');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryAllByTestId('gallery')).toHaveLength(0);
  });

  it('keeps a live chat running when it goes from the side to the full page', async () => {
    const { goTo } = openApp('/automations');
    fireEvent.change(await screen.findByRole('textbox'), {
      target: { value: 'half a thought' },
    });

    await goTo('/chat');

    expect(screen.getAllByDisplayValue('half a thought')).toHaveLength(1);
  });

  it('keeps the chat from taking focus on the way to the gallery', () => {
    openApp('/chat');
    const scroller = screen.getByTestId('chat-gallery-scroller');
    vi.spyOn(scroller, 'scrollTo').mockImplementation(() => undefined);

    fireEvent.click(screen.getByTestId('gallery'));
    moveTo({ scroller, top: 40 });
    expect(galleryActive()).toBe('true');

    moveTo({ scroller, top: 20 });
    expect(galleryActive()).toBe('false');
  });

  it('counts the gallery as seen once per visit', async () => {
    const { goTo } = openApp('/chat');
    scrollTo('gallery');
    scrollTo('chat');
    scrollTo('gallery');
    expect(sendEvent).toHaveBeenCalledExactlyOnceWith({
      eventType: TemplateTelemetryEventType.EXPLORE_VIEW,
      userId: 'user-1',
    });

    await goTo('/automations');
    await goTo('/chat');
    scrollTo('gallery');
    expect(sendEvent).toHaveBeenCalledTimes(2);
  });

  it('the Home link goes back up to the chat', async () => {
    const { goTo } = openApp('/chat');
    scrollTo('gallery');
    await goTo('/chat#details');
    expect(galleryActive()).toBe('true');

    await goTo('/chat#details');

    expect(galleryActive()).toBe('false');
  });

  it('goes back up even when Browse all has not moved the page yet', () => {
    openApp('/chat');
    const scroller = screen.getByTestId('chat-gallery-scroller');
    vi.spyOn(scroller, 'scrollTo').mockImplementation(() => undefined);
    fireEvent.click(screen.getByTestId('gallery'));
    expect(galleryActive()).toBe('true');

    fireEvent.keyDown(document.body, { key: 'j', metaKey: true });

    expect(galleryActive()).toBe('false');
  });

  it.each([
    { name: 'new chat', key: { key: 'o', metaKey: true, shiftKey: true } },
    { name: 'jump to chat', key: { key: 'j', metaKey: true } },
  ])('the $name shortcut goes back up to the chat', async ({ key }) => {
    openApp('/chat');
    const composer = await screen.findByRole('textbox');
    scrollTo('gallery');
    expect(galleryActive()).toBe('true');

    fireEvent.keyDown(document.body, key);

    expect(galleryActive()).toBe('false');
    expect(composer.matches(':focus')).toBe(true);
  });

  it('the history shortcut goes back up to the list it opens, or to the composer when it closes it', async () => {
    openApp('/chat');
    const composer = await screen.findByRole('textbox');
    scrollTo('gallery');

    fireEvent.keyDown(document.body, HISTORY_KEYS);

    expect(galleryActive()).toBe('false');
    expect(
      screen.getByRole('button', { name: 'Old chat' }).matches(':focus'),
    ).toBe(true);

    scrollTo('gallery');
    fireEvent.keyDown(document.body, HISTORY_KEYS);

    expect(galleryActive()).toBe('false');
    expect(composer.matches(':focus')).toBe(true);
  });
});

const HISTORY_KEYS = { key: 'h', metaKey: true, shiftKey: true };

function openApp(path: string) {
  const router = createMemoryRouter(
    [
      {
        element: <ChatPanel />,
        children: [
          { path: '/chat', handle: shellHandles.chat, element: null },
          { path: '/automations', handle: shellHandles.project, element: null },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return { goTo: (to: string) => act(async () => router.navigate(to)) };
}

function moveTo({ scroller, top }: { scroller: HTMLElement; top: number }) {
  scroller.scrollTop = top;
  fireEvent.scroll(scroller);
}

function galleryActive(): string | null {
  return screen.getByTestId('gallery').getAttribute('aria-pressed');
}

function scrollTo(section: 'chat' | 'gallery') {
  act(() =>
    screen
      .getByTestId('chat-gallery-scroller')
      .scrollTo({ top: section === 'gallery' ? 600 : 0 }),
  );
}
