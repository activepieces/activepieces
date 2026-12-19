// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChatChrome } from '@/app/components/chat-panel/chat-chrome';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';

const layout = vi.hoisted(() => ({
  width: 'left' as string,
  canFloat: true,
  floating: false,
  overlay: false,
}));

vi.mock('i18next', () => ({
  default: { language: 'en' },
  t: (key: string) => key,
}));

vi.mock('@/app/components/chat-panel/chat-window', () => ({
  useChatWidth: () => layout.width,
  useFloating: () => ({
    canFloat: layout.canFloat,
    floating: layout.floating,
  }),
  useOverlay: () => layout.overlay,
  useActiveConversationId: () => null,
  useChatSheet: () => ({ show: vi.fn(), hide: vi.fn() }),
}));

vi.mock('@/components/providers/embed-provider', () => ({
  useEmbedding: () => ({ embedState: { isEmbedded: false } }),
}));

vi.mock('@/app/routes/chat-with-ai/ai-chat-box', () => ({
  AIChatBox: () => <div>chat body</div>,
}));

vi.mock('@/app/components/chat-panel/chat-history-list', () => ({
  ChatHistoryList: () => <div>history list</div>,
}));

vi.mock('@/app/components/chat-panel/chat-switcher', () => ({
  ChatSwitcher: () => <div>chat title</div>,
}));

vi.mock('@/features/workspace/lib/chat-panel-open', () => {
  const state = {
    newChatToken: 0,
    pendingPrompt: undefined,
    mode: 'left',
    conversationId: null,
    setOpen: vi.fn(),
    showConversation: vi.fn(),
    conversationCreated: vi.fn(),
    floatAnchor: null,
    dock: vi.fn(),
    float: vi.fn(),
  };
  const useChatPanel = Object.assign(
    (select: (current: typeof state) => unknown) => select(state),
    { getState: () => state },
  );
  return {
    useChatPanel,
    chatPanelUtils: {
      startNewChat: vi.fn(),
      showOnFullPage: vi.fn(),
    },
  };
});

function view() {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <ChatChrome />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';
  Object.assign(layout, {
    width: 'left',
    canFloat: true,
    floating: false,
    overlay: false,
  });
});

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

describe('ChatChrome layout button', () => {
  it('floats a docked chat', () => {
    render(view());
    click('Float over the page');
    expect(useChatPanel.getState().float).toHaveBeenCalled();
  });

  it('docks a floating chat to the side nearest the card', () => {
    layout.width = 'floating';
    const card = document.createElement('div');
    const panel = document.createElement('div');
    panel.id = 'ap-chat-panel';
    card.append(panel);
    document.body.append(card);
    card.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
    panel.getBoundingClientRect = () => new DOMRect(600, 100, 372, 600);
    render(view());
    click('Dock to the side');
    expect(useChatPanel.getState().dock).toHaveBeenCalledWith('right');
  });

  it('docks a floating chat left when it overlays a narrow builder', () => {
    Object.assign(layout, { width: 'floating', overlay: true });
    render(view());
    click('Dock to the side');
    expect(useChatPanel.getState().dock).toHaveBeenCalledWith('left');
  });

  it('shows no move button when the chat overlays a narrow builder', () => {
    Object.assign(layout, { canFloat: false, overlay: true });
    render(view());
    expect(screen.queryByRole('button', { name: /Move to the/ })).toBe(null);
  });

  it('moves the dock to the other side when the chat cannot float', () => {
    layout.canFloat = false;
    render(view());
    expect(screen.queryByRole('button', { name: 'Float over the page' })).toBe(
      null,
    );
    expect(screen.queryByRole('group', { name: 'Chat header' })).toBe(null);
    click('Move to the right');
    expect(useChatPanel.getState().dock).toHaveBeenCalledWith('right');
  });

  it('shows no layout button on the full page', () => {
    layout.width = 'full';
    render(view());
    expect(screen.queryByRole('button', { name: 'Float over the page' })).toBe(
      null,
    );
    expect(screen.queryByRole('button', { name: 'Dock to the side' })).toBe(
      null,
    );
  });
});

describe('ChatChrome', () => {
  it('keeps rendering when the chat moves from the dock to full page and back', () => {
    window.innerWidth = 1280;
    layout.width = 'left';
    const { rerender } = render(view());

    layout.width = 'full';
    rerender(view());
    layout.width = 'left';
    rerender(view());

    expect(screen.getByText('chat body')).toBeTruthy();
  });
});
