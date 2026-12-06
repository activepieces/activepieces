import { t } from 'i18next';
import { Pencil, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { ReactNode, memo, useMemo } from 'react';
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
import { chatTeamUtils, useChatTeam } from '@/features/chat/lib/chat-team';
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
import { TeamIcon } from './team-icon';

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
          <WideEmptyState incognito={incognito} />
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
  const onResource = RESOURCE_PAGES.some(
    (pattern) => matchPath({ path: pattern, end: false }, pathname) !== null,
  );
  const name = user?.firstName;
  const suggestions = narrowSuggestions({ onResource });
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

function WideEmptyState({ incognito }: { incognito: boolean }) {
  const { data: currentUser } = userHooks.useCurrentUser();
  const firstName = currentUser?.firstName ?? '';
  return (
    <div className="flex min-h-full flex-col justify-end px-3 pt-8 pb-5 @chat-sm/chat:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <Greeting firstName={firstName} incognito={incognito} />
      </div>
    </div>
  );
}

export function ChatEmptySuggestions({
  hidden,
  onFill,
}: {
  hidden: boolean;
  onFill: (text: string) => void;
}) {
  const { teamId, company, complete, reopen } = useChatTeam();
  const team = chatTeamUtils.find(teamId);

  return (
    <div
      aria-hidden={hidden || undefined}
      inert={hidden}
      className={cn(
        'flex flex-col gap-2.5 pt-4 transition-opacity duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:transition-none',
        hidden && 'opacity-0',
      )}
    >
      {team ? (
        <>
          <p className="flex items-center gap-1.5 text-xs text-gray-11">
            <TeamIcon teamId={team.id} className="size-3.5" />
            {company
              ? t('Teaming up with {team} at {company}', {
                  team: team.label,
                  company,
                })
              : t('Teaming up with {team}', { team: team.label })}
            <button
              type="button"
              onClick={reopen}
              aria-label={t('Change team')}
              title={t('Change team')}
              className="flex size-6 items-center justify-center rounded-md text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 hover:text-gray-12 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50"
            >
              <Pencil className="size-3.5" />
            </button>
          </p>
          <div className="flex flex-wrap gap-2">
            {team.tasks.map((task) => (
              <SuggestionChip key={task} onClick={() => onFill(task)}>
                {task}
              </SuggestionChip>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="text-sm font-medium text-gray-12">
            {t('Who am I teaming up with?')}
          </p>
          <div className="flex flex-wrap gap-2">
            {chatTeamUtils.teams().map((option) => (
              <SuggestionChip
                key={option.id}
                onClick={() => complete({ teamId: option.id, company })}
              >
                <TeamIcon teamId={option.id} className="size-4 text-gray-11" />
                {option.label}
              </SuggestionChip>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SuggestionChip({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-8 items-center gap-1.5 rounded-full border bg-gray-1 px-3 text-sm text-gray-12 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 active:bg-gray-4 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50"
    >
      {children}
    </button>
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
    () => greetingFor({ hour: new Date().getHours(), firstName }),
    [firstName],
  );

  return (
    <motion.div
      className="flex flex-col items-start gap-2"
      initial={{ opacity: 0, y: reduced ? 0 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <h1 className="text-balance font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
        {incognito ? t('Private Chat') : headline}
      </h1>
      {!incognito && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-base text-gray-11">
            {t('Ask me to research, write or automate anything.')}
          </p>
          <AppStrip />
        </div>
      )}
    </motion.div>
  );
}

const AppStrip = memo(function AppStrip() {
  const { pieces } = piecesHooks.usePieces({});
  const apps = useMemo(() => {
    const byName = new Map((pieces ?? []).map((piece) => [piece.name, piece]));
    return STRIP_APP_NAMES.map((name) => byName.get(name)).filter(
      (piece): piece is NonNullable<typeof piece> => !!piece?.logoUrl,
    );
  }, [pieces]);
  if (apps.length === 0) return null;
  const moreCount = Math.max(
    100,
    Math.floor((pieces?.length ?? 0) / 100) * 100,
  );
  return (
    <span className="flex items-center gap-1.5">
      <span className="flex items-center gap-1">
        {apps.map((piece) => (
          <LogoPlate
            key={piece.name}
            src={piece.logoUrl}
            alt={piece.displayName}
            title={piece.displayName}
            border
            className="size-6 rounded-md"
            innerClassName="p-1"
          />
        ))}
      </span>
      <span className="text-xs text-gray-11">
        {t('{count}+ apps', { count: moreCount })}
      </span>
    </span>
  );
});

function greetingFor({
  hour,
  firstName,
}: {
  hour: number;
  firstName: string;
}): string {
  if (hour < 12) {
    return firstName
      ? t('Good morning, {name}', { name: firstName })
      : t('Good morning');
  }
  if (hour < 18) {
    return firstName
      ? t('Good afternoon, {name}', { name: firstName })
      : t('Good afternoon');
  }
  return firstName
    ? t('Good evening, {name}', { name: firstName })
    : t('Good evening');
}

const STRIP_APP_NAMES = [
  '@activepieces/piece-gmail',
  '@activepieces/piece-slack',
  '@activepieces/piece-hubspot',
  '@activepieces/piece-notion',
  '@activepieces/piece-google-sheets',
  '@activepieces/piece-salesforce',
];

function narrowSuggestions({
  onResource,
}: {
  onResource: boolean;
}): Suggestion[] {
  const general: Suggestion[] = [
    { text: t('Build me a flow for new leads'), kind: 'build' },
    { text: t('Which flows saved the most time this month?'), kind: 'ask' },
    { text: t('Why did my last run fail?'), kind: 'ask' },
  ];
  const all: Suggestion[] = onResource
    ? [{ text: t('What can I do on this page?'), kind: 'ask' }, ...general]
    : general;
  return all.slice(0, NARROW_SUGGESTION_COUNT);
}

const NARROW_SUGGESTION_COUNT = 3;

const RESOURCE_PAGES = [
  `/projects/:projectId${routesThatRequireProjectId.singleFlow}`,
  `/projects/:projectId${routesThatRequireProjectId.singleTable}`,
];

type Suggestion = { text: string; kind: 'build' | 'ask' };
