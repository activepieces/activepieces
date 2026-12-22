import { TemplateTelemetryEventType } from '@activepieces/shared';
import { t } from 'i18next';
import { motion, useMotionValue, useTransform } from 'motion/react';
import { ComponentProps, ReactNode, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { chatDom } from '@/features/chat/lib/chat-dom';
import { TemplateGallery, templatesTelemetryApi } from '@/features/templates';
import {
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

export function ChatGalleryScroller({
  enabled,
  children,
}: ChatGalleryScrollerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLElement>(null);
  const headingToGallery = useRef(false);
  const lastTop = useRef(0);
  const [galleryActive, setGalleryActive] = useState(false);
  const progress = useMotionValue(0);
  const chatOpacity = useTransform(progress, [0, 0.7], [1, 0.3]);
  const chatScale = useTransform(progress, [0, 0.7], [1, 0.97]);

  if (!enabled && galleryActive) {
    setGalleryActive(false);
  }

  const chatHeight = () => chatRef.current?.offsetHeight ?? 0;
  const showGallery = () => {
    headingToGallery.current = true;
    setGalleryActive(true);
    scrollerRef.current?.scrollTo({ top: chatHeight() });
  };

  const onScroll = () => {
    const top = scrollerRef.current?.scrollTop ?? 0;
    progress.set(Math.min(1, top / Math.max(1, chatHeight())));
    if (top < lastTop.current) headingToGallery.current = false;
    lastTop.current = top;
    setGalleryActive(headingToGallery.current || top > chatHeight() / 2);
  };

  const showChat = () => {
    headingToGallery.current = false;
    scrollerRef.current?.scrollTo({ top: 0 });
    onScroll();
  };

  useReturnToChat({ galleryActive, showChat });

  useEffect(() => {
    if (enabled) return;
    progress.set(0);
    headingToGallery.current = false;
    lastTop.current = 0;
  }, [enabled, progress]);

  const askChat = (prompt: string) => {
    useChatPanel.getState().newChat(prompt);
    chatPanelUtils.showOnFullPage(null);
  };

  return (
    <div
      ref={scrollerRef}
      data-testid="chat-gallery-scroller"
      onScroll={enabled ? onScroll : undefined}
      className={
        enabled
          ? 'absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-y-contain scroll-smooth motion-reduce:scroll-auto'
          : 'contents'
      }
    >
      <motion.section
        ref={chatRef}
        inert={galleryActive}
        style={{ opacity: chatOpacity, scale: chatScale }}
        className={cn(
          enabled
            ? 'relative h-[calc(100%-9.375rem)] origin-top snap-start snap-always [&_*]:overscroll-y-contain'
            : 'contents',
        )}
      >
        {children}
      </motion.section>
      {enabled && (
        <GallerySection
          active={galleryActive}
          revealProgress={progress}
          onShowChat={showChat}
          onShowGallery={showGallery}
          onAskChat={askChat}
        />
      )}
    </div>
  );
}

function GallerySection(props: ComponentProps<typeof TemplateGallery>) {
  const { active } = props;
  const counted = useRef(false);

  useEffect(() => {
    if (!active || counted.current) return;
    counted.current = true;
    templatesTelemetryApi
      .sendEvent({
        eventType: TemplateTelemetryEventType.EXPLORE_VIEW,
        userId: authenticationSession.getCurrentUserId() ?? undefined,
      })
      .catch(() => undefined);
  }, [active]);

  return (
    <section
      aria-label={t('Ready-made workflows')}
      className="flex min-h-full snap-start flex-col pt-3"
    >
      <TemplateGallery {...props} />
    </section>
  );
}

function useReturnToChat({
  galleryActive,
  showChat,
}: {
  galleryActive: boolean;
  showChat: () => void;
}) {
  const latestShowChat = useRef(showChat);
  latestShowChat.current = showChat;
  const location = useLocation();
  const lastLocation = useRef(location);

  useEffect(() => {
    const previous = lastLocation.current;
    lastLocation.current = location;
    if (location.key === previous.key) return;
    const openedPanel =
      location.pathname === previous.pathname &&
      (location.search !== previous.search || location.hash !== previous.hash);
    if (galleryActive && !openedPanel) latestShowChat.current();
  }, [location, galleryActive]);

  useEffect(() => {
    if (!galleryActive) return;
    let landing: (() => HTMLElement | null) | null = null;
    const onKey = (event: KeyboardEvent) => {
      const shortcut = chatDom.shortcutOf(event);
      if (shortcut === null) return;
      landing =
        shortcut === 'history' && !chatDom.historyList()
          ? chatDom.historyList
          : chatDom.composer;
      latestShowChat.current();
    };
    const unsubscribe = useChatPanel.subscribe((state, previous) => {
      if (state.newChatToken === previous.newChatToken) return;
      landing = chatDom.composer;
      latestShowChat.current();
    });
    window.addEventListener('keydown', onKey, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
      unsubscribe();
      landing?.()?.focus({ preventScroll: true });
    };
  }, [galleryActive]);
}

type ChatGalleryScrollerProps = {
  enabled: boolean;
  children: ReactNode;
};
