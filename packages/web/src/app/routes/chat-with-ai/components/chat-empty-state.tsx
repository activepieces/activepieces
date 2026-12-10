import { Permission } from '@activepieces/core-utils';
import { PersonalizationUseCase, TemplateType } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ArrowUp, PenLine, Sparkles } from 'lucide-react';
import { ReactNode } from 'react';
import { matchPath, useLocation } from 'react-router-dom';

import { ImageWithFallback } from '@/components/custom/image-with-fallback';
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
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { templatesApi } from '@/features/templates/api/templates-api';
import {
  chatPanelUtils,
  useChatPanel,
} from '@/features/workspace/lib/chat-panel-open';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import {
  useAuthorization,
  useIsPlatformAdmin,
} from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { routesThatRequireProjectId } from '@/lib/route-utils';
import { cn } from '@/lib/utils';

import { OnboardingWelcome } from './onboarding-welcome';

export function ChatEmptyState({
  incognito,
  onboarding,
  onSend,
  onFill,
}: {
  incognito: boolean;
  onboarding: boolean;
  onSend: (text: string) => void;
  onFill: (text: string) => void;
}) {
  if (onboarding) {
    return (
      <div className="h-full">
        <div data-empty-state="narrow" className="h-full @chat-md/chat:hidden">
          <StartingPoints
            incognito={incognito}
            onSend={onSend}
            onFill={onFill}
          />
        </div>
        <div
          data-empty-state="wide"
          className="hidden h-full @chat-md/chat:block"
        >
          <OnboardingWelcome />
        </div>
      </div>
    );
  }
  return (
    <StartingPoints incognito={incognito} onSend={onSend} onFill={onFill} />
  );
}

function StartingPoints({
  incognito,
  onSend,
  onFill,
}: {
  incognito: boolean;
  onSend: (text: string) => void;
  onFill: (text: string) => void;
}) {
  const { data: user } = userHooks.useCurrentUser();
  const { pathname } = useLocation();
  const isAdmin = useIsPlatformAdmin();
  const onAdminPage = isAdmin && adminPageUtils.match(pathname) !== null;
  const onResource = RESOURCE_PAGES.some(
    (pattern) => matchPath({ path: pattern, end: false }, pathname) !== null,
  );
  const canBuild = useAuthorization().checkAccess(Permission.WRITE_FLOW);
  const personalization = usePersonalization({ enabled: !incognito });
  const templates = useStarterTemplates({ enabled: !onAdminPage && canBuild });
  const name = user?.firstName;
  const items = startingItems({
    onAdminPage,
    onResource,
    canBuild,
    researched: personalization.useCases ?? null,
    templates: templates.data ?? [],
  });
  const loading = !onAdminPage && canBuild && templates.isLoading;
  const iconSlot = cn(
    ICON_SLOT,
    items.some((item) => item.pieces.length > 1) ? 'w-14' : 'w-4',
  );

  return (
    <div className="flex min-h-full flex-col justify-end px-3 pt-8 pb-4 @chat-sm/chat:px-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <h2 className="text-base font-semibold text-balance text-gray-12 @chat-md/chat:text-2xl @chat-md/chat:tracking-tight">
          {incognito
            ? t('Private Chat')
            : name
            ? t('Hi {name}, what can I help with?', { name })
            : t('What can I help with?')}
        </h2>
        {!incognito && (
          <ul aria-label={t('Starting points')} className="flex flex-col">
            {loading
              ? SKELETON_ROWS.map((width) => (
                  <li key={width} className="flex h-10 items-center gap-3 px-3">
                    <span className={cn(ICON_SLOT, 'w-4')}>
                      <Skeleton className="size-4 rounded-sm" />
                    </span>
                    <Skeleton className={cn('h-3.5', width)} />
                  </li>
                ))
              : items.map((item) => (
                  <li key={item.key}>
                    <StartingPointRow
                      item={item}
                      iconSlot={iconSlot}
                      onClick={() =>
                        item.kind === 'build'
                          ? onFill(item.prompt)
                          : onSend(item.prompt)
                      }
                    />
                  </li>
                ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function StartingPointRow({
  item,
  iconSlot,
  onClick,
}: {
  item: StartingItem;
  iconSlot: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      onClick={onClick}
      className="flex h-10 w-full items-center justify-start gap-3 px-3 text-left font-normal text-gray-12 hover:bg-gray-3"
    >
      <StartingPointIcon pieces={item.pieces} className={iconSlot} />
      <TextWithTooltip tooltipMessage={item.title}>
        <span className="min-w-0 flex-1 truncate">{item.title}</span>
      </TextWithTooltip>
      {item.kind === 'build' ? (
        <PenLine aria-hidden className="size-4 shrink-0 text-gray-11" />
      ) : (
        <ArrowUp aria-hidden className="size-4 shrink-0 text-gray-11" />
      )}
    </Button>
  );
}

function StartingPointIcon({
  pieces,
  className,
}: {
  pieces: string[];
  className: string;
}) {
  const { summaries } = piecesHooks.usePieceSummariesByNames({
    names: pieces,
  });
  if (summaries.length === 0) {
    return (
      <span className={className}>
        <Sparkles aria-hidden className="size-4 text-gray-11" />
      </span>
    );
  }
  return (
    <span className={className}>
      {summaries.slice(0, MAX_LOGOS).map((piece) => (
        <span
          key={piece.name}
          data-theme="light"
          className="size-4 shrink-0 rounded-sm bg-gray-1"
        >
          <ImageWithFallback src={piece.logoUrl} alt={piece.displayName} bare />
        </span>
      ))}
    </span>
  );
}

function useStarterTemplates({ enabled }: { enabled: boolean }) {
  const { platform } = platformHooks.useCurrentPlatform();
  const type = platform.plan.manageTemplatesEnabled
    ? TemplateType.CUSTOM
    : TemplateType.OFFICIAL;
  return useQuery({
    queryKey: ['templates', 'chat-starters', type],
    queryFn: async () => {
      const page = await templatesApi.list({ type });
      return page.data.slice(0, STARTER_COUNT).map((template) => ({
        name: template.name,
        summary: template.summary,
        pieces: template.pieces,
      }));
    },
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}

function startingItems({
  onAdminPage,
  onResource,
  canBuild,
  researched,
  templates,
}: {
  onAdminPage: boolean;
  onResource: boolean;
  canBuild: boolean;
  researched: PersonalizationUseCase[] | null;
  templates: StarterTemplate[];
}): StartingItem[] {
  const base: StartingItem[] = onAdminPage
    ? adminSuggestions()
    : !canBuild
    ? viewerSuggestions()
    : researched && researched.length > 0
    ? researched.map((card) => ({
        key: card.id,
        title: card.title,
        prompt: card.prompt,
        kind: 'build',
        pieces: [],
      }))
    : templates.length > 0
    ? templates.map((template) => ({
        key: template.name,
        title: template.name,
        prompt: t('Build this flow for me: {name}. {summary}', {
          name: template.name,
          summary: template.summary,
        }),
        kind: 'build',
        pieces: template.pieces,
      }))
    : generalSuggestions();
  const withPage: StartingItem[] =
    onResource && !onAdminPage
      ? [
          {
            key: 'this-page',
            title: t('What can I do on this page?'),
            prompt: t('What can I do on this page?'),
            kind: 'ask',
            pieces: [],
          },
          ...base,
        ]
      : base;
  return withPage.slice(0, STARTER_COUNT);
}

function adminSuggestions(): StartingItem[] {
  return [
    t("Who hasn't signed in for 30 days?"),
    t('Rename the Marketing project'),
    t('What can an operator do?'),
  ].map((text) => ({
    key: text,
    title: text,
    prompt: text,
    kind: 'ask',
    pieces: [],
  }));
}

function viewerSuggestions(): StartingItem[] {
  return [
    t('Why did my last run fail?'),
    t('Which flows ran the most this week?'),
    t('What does each flow in this project do?'),
  ].map((text) => ({
    key: text,
    title: text,
    prompt: text,
    kind: 'ask',
    pieces: [],
  }));
}

function generalSuggestions(): StartingItem[] {
  return [
    { text: t('Build me a flow for new leads'), kind: 'build' as const },
    {
      text: t('Which flows saved the most time this month?'),
      kind: 'ask' as const,
    },
    { text: t('Why did my last run fail?'), kind: 'ask' as const },
  ].map(({ text, kind }) => ({
    key: text,
    title: text,
    prompt: text,
    kind,
    pieces: [],
  }));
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

const STARTER_COUNT = 3;
const MAX_LOGOS = 3;
const ICON_SLOT = 'flex shrink-0 items-center gap-1';
const SKELETON_ROWS = ['w-2/3', 'w-1/2', 'w-3/5'];

const RESOURCE_PAGES = [
  `/projects/:projectId${routesThatRequireProjectId.singleFlow}`,
  `/projects/:projectId${routesThatRequireProjectId.singleTable}`,
];

type StarterTemplate = { name: string; summary: string; pieces: string[] };

type StartingItem = {
  key: string;
  title: string;
  prompt: string;
  kind: 'build' | 'ask';
  pieces: string[];
};
