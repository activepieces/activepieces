import { PersonalizationUseCase } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import {
  CSSProperties,
  ReactNode,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { matchPath, useLocation } from 'react-router-dom';

import { LogoPlate } from '@/components/custom/logo-plate';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { adminPageUtils } from '@/features/chat/lib/admin-pages';
import { usePersonalization } from '@/features/chat/lib/use-personalization';
import { DEFAULT_USE_CASES } from '@/features/chat/use-cases/default-use-cases';
import { useCaseArtIds } from '@/features/chat/use-cases/use-case-art-ids';
import {
  ResolvedUseCase,
  UseCaseCard,
} from '@/features/chat/use-cases/use-case-card';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import {
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { routesThatRequireProjectId } from '@/lib/route-utils';
import { cn } from '@/lib/utils';

import { OnboardingWelcome } from './onboarding-welcome';

export function ChatEmptyState({
  incognito,
  hasInput,
  onboarding,
  showFlowCards,
  onSend,
  onFill,
}: {
  incognito: boolean;
  hasInput: boolean;
  onboarding: boolean;
  showFlowCards: boolean;
  onSend: (text: string) => void;
  onFill: (text: string) => void;
}) {
  return (
    <div className="h-full">
      <div data-empty-state="narrow" className="h-full @chat-md/chat:hidden">
        <NarrowEmptyState onSend={onSend} onFill={onFill} />
      </div>
      <div
        data-empty-state="wide"
        className="hidden h-full @chat-md/chat:block"
      >
        {onboarding ? (
          <OnboardingWelcome />
        ) : (
          <WideEmptyState
            incognito={incognito}
            hasInput={hasInput}
            showFlowCards={showFlowCards}
            onSuggestionClick={onFill}
          />
        )}
      </div>
    </div>
  );
}

function NarrowEmptyState({
  onSend,
  onFill,
}: {
  onSend: (text: string) => void;
  onFill: (text: string) => void;
}) {
  const { data: user } = userHooks.useCurrentUser();
  const { pathname } = useLocation();
  const name = user?.firstName;
  const isAdmin = useIsPlatformAdmin();
  const suggestions = narrowSuggestions({
    family: familyFor({ pathname, isAdmin }),
  });
  return (
    <div className="flex h-full flex-col justify-end gap-3 px-3 pb-3 @chat-sm/chat:px-6">
      <p className="text-base font-semibold text-gray-12">
        {name
          ? t('Hi {name}, what can I help with?', { name })
          : t('What can I help with?')}
      </p>
      <div className="flex flex-col items-start gap-1.5">
        {suggestions.map(({ text, kind }) => {
          return (
            <Button
              key={text}
              variant="ghost"
              onClick={() => (kind === 'build' ? onFill(text) : onSend(text))}
              className="h-auto max-w-full justify-start rounded-full border px-3 py-1.5 text-gray-11 hover:bg-gray-3 active:bg-gray-4"
            >
              <TextWithTooltip tooltipMessage={text}>
                <span className="min-w-0">{text}</span>
              </TextWithTooltip>
            </Button>
          );
        })}
      </div>
    </div>
  );
}

function WideEmptyState({
  onSuggestionClick,
  incognito,
  hasInput,
}: {
  onSuggestionClick: (text: string) => void;
  incognito: boolean;
  showFlowCards: boolean;
  hasInput: boolean;
}) {
  const { data: currentUser } = userHooks.useCurrentUser();
  const firstName = currentUser?.firstName ?? '';
  const personalization = usePersonalization({ enabled: !incognito });
  const cards = useMemo(
    () => resolveCards({ researched: personalization.useCases }),
    [personalization.useCases],
  );

  if (incognito) {
    return (
      <div className="flex min-h-full flex-col justify-center px-6 pt-8 pb-6">
        <div className="max-w-3xl mx-auto w-full">
          <Greeting firstName={firstName} incognito />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col px-6 pt-16 pb-6">
      <div className="max-w-3xl mx-auto w-full">
        <div className="flex flex-row items-center gap-10">
          <div className="min-w-0 flex-1 max-w-md">
            <Greeting firstName={firstName} incognito={false} />
          </div>
          <AppMarquee />
        </div>
        <CollapseOnInput collapsed={hasInput}>
          <ExampleCards cards={cards} onSuggestionClick={onSuggestionClick} />
        </CollapseOnInput>
      </div>
    </div>
  );
}

function CollapseOnInput({
  collapsed,
  children,
}: {
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'grid transition-opacity duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:transition-none',
        collapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
      )}
    >
      <div className="min-h-0 overflow-y-clip">{children}</div>
    </div>
  );
}

export function SetupRequiredState() {
  const isAdmin = useIsPlatformAdmin();

  const connect = () => {
    chatPanelUtils.openBeside({
      route: '/platform/ai',
      push: true,
      name: t('AI providers'),
    });
    if (!windowSizeHooks.isPhone()) {
      useChatPanel.getState().setOpen(true);
    }
  };

  return (
    <ChatNotice
      icon={<Sparkles className="size-5 text-gray-11" />}
      title={t('Chat needs an AI provider')}
      body={
        isAdmin
          ? t('Connect an AI provider to start chatting.')
          : t('Ask an admin to connect an AI provider.')
      }
      action={
        isAdmin ? (
          <Button size="sm" onClick={connect}>
            {t('Connect an AI provider')}
          </Button>
        ) : null
      }
    />
  );
}

function ChatNotice({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="@container flex h-full min-w-0 flex-1 flex-col">
      <Empty className="items-center justify-center gap-3 rounded-none px-4 pt-4 pb-6 text-center md:px-4 md:pt-4 md:pb-6 @chat-md:px-6">
        <EmptyHeader className="items-center gap-0 text-center">
          <EmptyMedia
            variant="icon"
            className="mb-3 rounded-lg @chat-md:size-12"
          >
            {icon}
          </EmptyMedia>
          <EmptyTitle
            className="text-gray-12 @chat-md:text-xl"
            role="heading"
            aria-level={2}
          >
            {title}
          </EmptyTitle>
          {body && (
            <EmptyDescription className="mt-1 max-w-md text-sm">
              {body}
            </EmptyDescription>
          )}
        </EmptyHeader>
        {action}
      </Empty>
    </div>
  );
}

export function MessageSkeletons() {
  return (
    <div className="space-y-8 animate-in fade-in duration-(--dur-base) ease-(--ease-ap-out) py-4 motion-reduce:animate-none">
      <div className="flex justify-end">
        <Skeleton className="h-10 w-48 rounded-xl" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

function Greeting({
  firstName,
  incognito,
}: {
  firstName: string;
  incognito: boolean;
}) {
  const reduced = useReducedMotion();
  const headline = useMemo(
    () =>
      GREETING_HEADLINES[Math.floor(Math.random() * GREETING_HEADLINES.length)],
    [],
  );

  return (
    <motion.div
      className="flex flex-col items-start gap-3.5"
      initial={{ opacity: 0, y: reduced ? 0 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <h1 className="text-3xl sm:text-5xl font-semibold leading-tight text-balance font-serif">
        {incognito
          ? t('Private Chat')
          : firstName
          ? t(headline.withName, { name: firstName })
          : t(headline.plain)}
      </h1>
      {!incognito && (
        <p className="text-base text-gray-11 max-w-xl">
          {t(
            "I don't just answer questions — I do the work, end to end, across every app you use. Whatever you're picturing, I can probably go further.",
          )}
        </p>
      )}
    </motion.div>
  );
}

const AppMarquee = memo(function AppMarquee() {
  const { pieces, isLoading } = piecesHooks.usePieces({});
  const reducedMotion = useReducedMotion();

  const columns = useMemo(() => {
    const byName = new Map((pieces ?? []).map((piece) => [piece.name, piece]));
    const apps = FEATURED_APP_NAMES.map((name) => {
      const piece = byName.get(name);
      if (!piece?.logoUrl) {
        return undefined;
      }
      return {
        name: piece.name,
        displayName: piece.displayName,
        logoUrl: piece.logoUrl,
      };
    }).filter((app): app is ResolvedApp => app !== undefined);

    return [0, 1, 2].map((col) => apps.filter((_, i) => i % 3 === col));
  }, [pieces]);

  if (isLoading) {
    return (
      <div className="flex shrink-0 gap-3 self-center">
        {[0, 1, 2].map((col) => (
          <div key={col} className="flex flex-col gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="size-14 rounded-xl" />
            ))}
          </div>
        ))}
      </div>
    );
  }

  if (columns.every((col) => col.length === 0)) {
    return null;
  }

  const moreCount = Math.max(
    100,
    Math.floor((pieces?.length ?? 0) / 100) * 100,
  );

  return (
    <div className="flex shrink-0 flex-col items-center gap-3 self-center">
      <div className="relative flex h-56 gap-3 overflow-hidden">
        {columns.map((col, i) => (
          <MarqueeColumn
            key={i}
            apps={col}
            reverse={i % 2 === 1}
            paused={!!reducedMotion}
          />
        ))}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-10 bg-linear-to-b from-gray-1 to-gray-1/0" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-10 bg-linear-to-t from-gray-1 to-gray-1/0" />
      </div>
      <span className="text-xs font-medium text-gray-11">
        {t('{count}+ apps', { count: moreCount })}
      </span>
    </div>
  );
});

// Each tile is `size-14` (56px) tall with a `mb-3` (12px) gap, so one logo advances the
// strip by 68px. The strip is duplicated, so one full copy is `apps.length * 68px`. The loop
// must translate by exactly that distance: `translateY(-50%)` cannot be used because the
// column is a stretched flex item (its height is the 224px row, not its 800px+ content).
const TILE_ADVANCE_PX = 68;

const MarqueeColumn = memo(function MarqueeColumn({
  apps,
  reverse,
  paused,
}: {
  apps: ResolvedApp[];
  reverse: boolean;
  paused: boolean;
}) {
  const strip = [...apps, ...apps];

  return (
    <div
      className={cn(
        'flex flex-col',
        !paused &&
          (reverse
            ? 'animate-[slot-spin_linear_infinite_reverse]'
            : 'animate-[slot-spin_linear_infinite]'),
      )}
      style={
        paused
          ? undefined
          : ({
              '--marquee-loop': `${apps.length * TILE_ADVANCE_PX}px`,
              animationDuration: `${apps.length * 2200}ms`,
            } as CSSProperties)
      }
    >
      {strip.map((app, i) => (
        <LogoPlate
          key={`${app.name}-${i}`}
          src={app.logoUrl}
          alt={app.displayName}
          className="mb-3 size-14 rounded-xl p-2.5 shadow-sm ring-1 ring-gray-6/50"
        />
      ))}
    </div>
  );
});

function ExampleCards({
  cards,
  onSuggestionClick,
}: {
  cards: ResolvedUseCase[];
  onSuggestionClick: (text: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const reducedMotion = useReducedMotion();

  const handleToggle = () => setExpanded((value) => !value);

  return (
    <div className={cn('mt-16', expanded && 'pb-16')}>
      {expanded ? (
        <motion.div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
        >
          {cards.map((card) => (
            <UseCaseCard
              key={card.key}
              card={card}
              delay={0}
              onSelect={onSuggestionClick}
              className="h-full w-full"
            />
          ))}
        </motion.div>
      ) : (
        <CardCarousel>
          {cards.slice(0, COLLAPSED_CARD_COUNT).map((card, i) => (
            <UseCaseCard
              key={card.key}
              card={card}
              delay={i * CARD_STAGGER_S}
              onSelect={onSuggestionClick}
              className="min-w-[150px] flex-1 basis-0"
            />
          ))}
        </CardCarousel>
      )}

      <div className="mt-6 flex justify-center">
        <button
          type="button"
          onClick={handleToggle}
          className="flex items-center gap-1.5 text-sm font-medium text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:text-gray-12 cursor-pointer"
        >
          {expanded ? t('Show less') : t('More and bigger')}
          <ChevronDown
            className={cn(
              'size-4 transition-transform duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:transition-none',
              expanded && 'rotate-180',
            )}
          />
        </button>
      </div>
    </div>
  );
}

function CardCarousel({ children }: { children: ReactNode }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ atStart: true, atEnd: false });

  const updateEdges = () => {
    const el = scrollerRef.current;
    if (!el) {
      return;
    }
    const atStart = el.scrollLeft <= 1;
    const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 1;
    setEdges({ atStart, atEnd });
  };

  useEffect(() => {
    updateEdges();
    const el = scrollerRef.current;
    if (!el) {
      return;
    }
    const observer = new ResizeObserver(updateEdges);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) {
      return;
    }
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) {
        return;
      }
      const lineHeight = 16;
      const amount = e.deltaMode === 1 ? e.deltaY * lineHeight : e.deltaY;
      const scrollParent = findScrollableAncestor(el);
      if (scrollParent) {
        scrollParent.scrollTop += amount;
      } else {
        window.scrollBy(0, amount);
      }
      e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const scrollByPage = (direction: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el) {
      return;
    }
    el.scrollBy({
      left: direction * Math.round(el.clientWidth * 0.8),
      behavior: 'smooth',
    });
  };

  return (
    <div className="relative">
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-y-0 left-0 z-20 w-16 bg-gradient-to-r from-gray-1 to-transparent transition-opacity duration-(--dur-base) ease-(--ease-ap-out)',
          edges.atStart ? 'opacity-0' : 'opacity-100',
        )}
      />
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-y-0 right-0 z-20 w-16 bg-gradient-to-l from-gray-1 to-transparent transition-opacity duration-(--dur-base) ease-(--ease-ap-out)',
          edges.atEnd ? 'opacity-0' : 'opacity-100',
        )}
      />
      {!edges.atStart && (
        <CarouselArrow direction="left" onClick={() => scrollByPage(-1)} />
      )}
      {!edges.atEnd && (
        <CarouselArrow direction="right" onClick={() => scrollByPage(1)} />
      )}
      <div
        ref={scrollerRef}
        onScroll={updateEdges}
        className="flex w-[calc(100%+0.25rem)] -translate-x-0.5 snap-x gap-4 overflow-x-auto scroll-smooth px-0.5 pt-0.5 pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
    </div>
  );
}

function findScrollableAncestor(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node) {
    const overflowY = getComputedStyle(node).overflowY;
    const scrollable =
      (overflowY === 'auto' ||
        overflowY === 'scroll' ||
        overflowY === 'overlay') &&
      node.scrollHeight > node.clientHeight;
    if (scrollable) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function CarouselArrow({
  direction,
  onClick,
}: {
  direction: 'left' | 'right';
  onClick: () => void;
}) {
  const Icon = direction === 'left' ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={direction === 'left' ? t('Scroll left') : t('Scroll right')}
      onClick={onClick}
      className={cn(
        'absolute top-1/2 z-30 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-gray-6 bg-gray-1/90 text-gray-12 shadow-md backdrop-blur transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-1',
        direction === 'left' ? 'left-2' : 'right-2',
      )}
    >
      <Icon className="size-5" />
    </button>
  );
}

const GREETING_HEADLINES: GreetingHeadline[] = [
  { withName: 'Dream big, {name}.', plain: 'Dream big.' },
  { withName: 'Think bigger, {name}.', plain: 'Think bigger.' },
  { withName: 'Aim higher, {name}.', plain: 'Aim higher.' },
  { withName: 'Reach further, {name}.', plain: 'Reach further.' },
  { withName: 'Go all in, {name}.', plain: 'Go all in.' },
  { withName: 'Push harder, {name}.', plain: 'Push harder.' },
  { withName: 'Expect more, {name}.', plain: 'Expect more.' },
  { withName: 'Raise the bar, {name}.', plain: 'Raise the bar.' },
  { withName: 'Go bolder, {name}.', plain: 'Go bolder.' },
  { withName: 'Be ambitious, {name}.', plain: 'Be ambitious.' },
];

const FEATURED_APP_NAMES = [
  '@activepieces/piece-gmail',
  '@activepieces/piece-slack',
  '@activepieces/piece-microsoft-outlook',
  '@activepieces/piece-notion',
  '@activepieces/piece-hubspot',
  '@activepieces/piece-salesforce',
  '@activepieces/piece-google-sheets',
  '@activepieces/piece-stripe',
  '@activepieces/piece-microsoft-teams',
  '@activepieces/piece-google-drive',
  '@activepieces/piece-shopify',
  '@activepieces/piece-zendesk',
  '@activepieces/piece-github',
  '@activepieces/piece-jira-cloud',
  '@activepieces/piece-airtable',
  '@activepieces/piece-openai',
];

type ResolvedApp = {
  name: string;
  displayName: string;
  logoUrl: string;
};

type GreetingHeadline = {
  withName: string;
  plain: string;
};

function resolveCards({
  researched,
}: {
  researched: PersonalizationUseCase[] | null;
}): ResolvedUseCase[] {
  if (researched && researched.length > 0) {
    return useCaseArtIds.withUniqueArt(
      researched.map((card) => ({
        key: card.id,
        imageId: card.imageId,
        title: card.title,
        prompt: card.prompt,
        ...(card.kind ? { kind: card.kind } : {}),
      })),
    );
  }
  return DEFAULT_USE_CASES.map((card) => ({
    key: card.id,
    imageId: card.id,
    title: card.title,
    prompt: card.prompt,
  }));
}

function familyFor({
  pathname,
  isAdmin,
}: {
  pathname: string;
  isAdmin: boolean;
}): SuggestionFamily {
  if (isAdmin && adminPageUtils.match(pathname) !== null) return 'admin';
  const page = FAMILY_PAGES.find(({ patterns }) =>
    patterns.some((path) => matchPath({ path, end: true }, pathname) !== null),
  );
  return page?.family ?? 'flows';
}

function narrowSuggestions({
  family,
}: {
  family: SuggestionFamily;
}): Suggestion[] {
  switch (family) {
    case 'admin':
      return [
        { text: t('Show me users inactive for 30 days'), kind: 'ask' },
        { text: t('Show me the projects with the most flows'), kind: 'ask' },
        { text: t('Show me what each role can do'), kind: 'ask' },
      ];
    case 'agents':
      return [
        {
          text: t('Create an agent that answers support emails'),
          kind: 'build',
        },
        { text: t('Create an agent that summarizes meetings'), kind: 'build' },
        {
          text: t('Create an agent that drafts weekly reports'),
          kind: 'build',
        },
      ];
    case 'flow':
      return [
        { text: t('Explain what this flow does'), kind: 'ask' },
        { text: t('Add a step that posts to Slack'), kind: 'build' },
        { text: t('Find out why the last run failed'), kind: 'ask' },
      ];
    case 'table':
      return [
        { text: t('Summarize this table'), kind: 'ask' },
        { text: t('Find duplicate rows in this table'), kind: 'ask' },
        { text: t('Explain what I can do on this page'), kind: 'ask' },
      ];
    case 'flows':
      return [
        {
          text: t('Build a flow that alerts Slack on new leads'),
          kind: 'build',
        },
        {
          text: t('Build a flow that saves attachments to Drive'),
          kind: 'build',
        },
        {
          text: t('Build a flow that sends a daily sales summary'),
          kind: 'build',
        },
      ];
  }
}

const COLLAPSED_CARD_COUNT = 4;
const CARD_STAGGER_S = 0.03;

const FAMILY_PAGES: { family: SuggestionFamily; patterns: string[] }[] = [
  {
    family: 'flow',
    patterns: [`/projects/:projectId${routesThatRequireProjectId.singleFlow}`],
  },
  {
    family: 'table',
    patterns: [`/projects/:projectId${routesThatRequireProjectId.singleTable}`],
  },
  { family: 'agents', patterns: ['/agents', '/projects/:projectId/agents'] },
];

type Suggestion = { text: string; kind: 'build' | 'ask' };
type SuggestionFamily = 'admin' | 'agents' | 'flow' | 'table' | 'flows';
