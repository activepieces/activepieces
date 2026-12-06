import { isObject } from '@activepieces/core-utils';
import { TemplateTelemetryEventType } from '@activepieces/shared';
import { t } from 'i18next';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { templatesTelemetryApi } from '@/features/templates';
import {
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { userHooks } from '@/hooks/user-hooks';
import { cn } from '@/lib/utils';

import { ExploreSection } from './explore/explore-section';

export function ChatExploreScroller({
  enabled,
  children,
}: ChatExploreScrollerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLElement>(null);
  const exploreSeen = useRef(false);
  const [active, setActive] = useState<SectionName>('chat');
  const { state, key } = useLocation();
  const openOnExplore = isExploreEntry(state);
  const { data: currentUser } = userHooks.useCurrentUser();

  useEffect(() => {
    if (!enabled || !openOnExplore) return;
    scrollerRef.current?.scrollTo({
      top: chatRef.current?.offsetHeight ?? 0,
      behavior: 'instant',
    });
  }, [enabled, openOnExplore, key]);

  if (!enabled) {
    return <>{children}</>;
  }

  const show = (section: SectionName) =>
    scrollerRef.current?.scrollTo({
      top: section === 'explore' ? chatRef.current?.offsetHeight ?? 0 : 0,
    });

  const onScroll = () => {
    const scroller = scrollerRef.current;
    const chatHeight = chatRef.current?.offsetHeight ?? 0;
    if (!scroller) return;
    const next: SectionName =
      scroller.scrollTop > chatHeight / 2 ? 'explore' : 'chat';
    if (next === active) return;
    setActive(next);
    if (next === 'explore' && !exploreSeen.current) {
      exploreSeen.current = true;
      templatesTelemetryApi.sendEvent({
        eventType: TemplateTelemetryEventType.EXPLORE_VIEW,
        userId: currentUser?.id,
      });
    }
  };

  const askChat = (prompt: string) => {
    show('chat');
    useChatPanel.getState().newChat(prompt);
    chatPanelUtils.showOnFullPage(null);
  };

  return (
    <div className="absolute inset-0">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-[radial-gradient(60%_90%_at_50%_100%,var(--accent-4),transparent)]"
      />
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        data-testid="chat-explore-scroller"
        data-section={active}
        className="absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-y-contain scroll-smooth motion-reduce:scroll-auto"
      >
        <section
          ref={chatRef}
          aria-label={t('Chat')}
          inert={active === 'explore'}
          className="relative h-[calc(100%-9.5rem)] snap-start snap-always [&_*]:overscroll-y-contain"
        >
          {children}
        </section>
        <section
          id={EXPLORE_SECTION_ID}
          aria-label={t('Explore')}
          className="relative flex min-h-full snap-start flex-col pt-6"
        >
          <ExploreSection
            active={active === 'explore'}
            onShowChat={() => show('chat')}
            onShowExplore={() => show('explore')}
            onAskChat={askChat}
          />
        </section>
      </div>
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-x-3 bottom-0 h-14 bg-linear-to-t from-panel to-transparent transition-opacity duration-200 md:inset-x-10',
          active === 'explore' && 'opacity-0',
        )}
      />
    </div>
  );
}

function isExploreEntry(state: unknown): boolean {
  return isObject(state) && state[EXPLORE_STATE] === true;
}

export const EXPLORE_STATE = 'openExplore';
export const EXPLORE_SECTION_ID = 'chat-explore';

type SectionName = 'chat' | 'explore';

type ChatExploreScrollerProps = {
  enabled: boolean;
  children: ReactNode;
};
