import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useSonner } from 'sonner';

import { Toaster } from '@/components/ui/sonner';
import {
  ChatWidth,
  chatLayoutUtils,
} from '@/features/workspace/lib/chat-layout';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

import { useShownChatWidth } from './chat-panel/chat-window';

export function AppToaster() {
  const panelMounted = useChatPanel((s) => s.panelMounted);
  const [chatWidth, setChatWidth] = useState<ChatWidth | null>(null);
  const floatsLeft = useChatPanel((s) =>
    chatLayoutUtils.cornerIsLeft(s.floatAnchor?.corner ?? 'bottom-right'),
  );
  const floatSide = floatsLeft ? 'floating-left' : 'floating-right';
  const target = panelMounted
    ? chatWidth === 'floating'
      ? floatSide
      : chatWidth
    : null;
  const showing = useSonner().toasts.length > 0;
  const [placedFor, setPlacedFor] = useState<ToastTarget>(target);
  if (!showing && placedFor !== target) {
    setPlacedFor(target);
  }
  const cardLeft = useCardLeft(placedFor === 'right');
  const placement =
    placedFor === 'floating-left' || placedFor === 'floating-right'
      ? besideFloatingCard(placedFor)
      : chatLayoutUtils.toastPlacementFor(placedFor, cardLeft);
  return (
    <>
      {panelMounted && <ChatWidthProbe onChange={setChatWidth} />}
      <Toaster
        position={placement.position}
        offset={placement.offset}
        mobileOffset={placement.offset}
      />
    </>
  );
}

function useCardLeft(enabled: boolean): number | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!enabled) return () => undefined;
      const observer = new ResizeObserver(onChange);
      const card = document.querySelector(chatLayoutUtils.PAGE_CARD_SELECTOR);
      if (card) observer.observe(card);
      window.addEventListener('resize', onChange);
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', onChange);
      };
    },
    [enabled],
  );
  return useSyncExternalStore(subscribe, () =>
    enabled ? cardLeftEdge() : null,
  );
}

function cardLeftEdge(): number | null {
  const card = document.querySelector(chatLayoutUtils.PAGE_CARD_SELECTOR);
  return card ? Math.round(card.getBoundingClientRect().left) : null;
}

function besideFloatingCard(target: 'floating-left' | 'floating-right') {
  const card = document
    .getElementById(chatLayoutUtils.PANEL_ID)
    ?.parentElement?.getBoundingClientRect();
  const edge = chatLayoutUtils.FLOAT_INSET + 1;
  const bottom = card ? window.innerHeight - card.bottom + edge : edge;
  return target === 'floating-left'
    ? {
        position: 'bottom-right' as const,
        offset: {
          right: card ? window.innerWidth - card.right + edge : edge,
          bottom,
        },
      }
    : {
        position: 'bottom-left' as const,
        offset: { left: card ? card.left + edge : edge, bottom },
      };
}

function ChatWidthProbe({
  onChange,
}: {
  onChange: (chatWidth: ChatWidth) => void;
}) {
  const chatWidth = useShownChatWidth();
  useEffect(() => {
    onChange(chatWidth);
  }, [chatWidth, onChange]);
  return null;
}

type ToastTarget = ChatWidth | 'floating-left' | 'floating-right' | null;
