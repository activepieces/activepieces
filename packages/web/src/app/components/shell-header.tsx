import { isNil } from '@activepieces/core-utils';
import { ApFlagId, ProjectType } from '@activepieces/shared';
import { t } from 'i18next';
import { BookOpen, Lock, Megaphone } from 'lucide-react';
import { ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { Trans } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';

import { Shortcut } from '@/components/custom/shortcut';
import {
  ChatSparkIcon,
  ChatWaitingDot,
  chatWaitingLabel,
} from '@/components/icons/chat-spark';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useConversationTitle } from '@/features/chat/lib/use-conversation-title';
import {
  ApProjectDisplay,
  getProjectName,
  projectCollectionUtils,
} from '@/features/projects';
import { chatLayoutUtils } from '@/features/workspace/lib/chat-layout';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { ShellCrumbSlot } from '@/features/workspace/lib/shell-crumb-slot';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import {
  useChatWaiting,
  useWaitingGateId,
} from '@/features/workspace/lib/use-chat-waiting';
import { flagsHooks } from '@/hooks/flags-hooks';
import { safeStorage } from '@/lib/safe-storage';
import { RouteHandle } from '@/lib/shell-handle';
import { cn } from '@/lib/utils';

export function useShellHeaderShown(handle: RouteHandle): boolean {
  const chatOn = useChatOn();
  const { data: showCommunity } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_COMMUNITY,
  );
  const { projectId } = useParams();
  return (
    handle.shell === 'platform' ||
    !isNil(projectId) ||
    !isNil(handle.crumb) ||
    showCommunity === true ||
    (chatOn && handle.chat !== 'full')
  );
}

export function ShellHeader({
  handle,
  tight,
}: {
  handle: RouteHandle;
  tight: boolean;
}) {
  const chatOn = useChatOn();
  const { data: showCommunity } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_COMMUNITY,
  );
  return (
    <header
      className={cn(
        '@container/header flex h-13 shrink-0 items-center gap-3 pb-1 max-md:hidden',
        tight ? 'pr-2.5 pl-0.5' : 'pr-2 pl-2',
      )}
    >
      <ShellBreadcrumb handle={handle} />
      <div className="ml-auto flex shrink-0 items-center gap-1 [view-transition-name:ap-header-actions]">
        {showCommunity && (
          <>
            <HeaderLink href={DOCS_URL} icon={<BookOpen />} label={t('Docs')} />
            <HeaderLink
              href={CHANGELOG_URL}
              icon={<Megaphone />}
              label={t("What's new")}
            />
          </>
        )}
        {chatOn && handle.chat !== 'full' && <AskAiButton />}
      </div>
    </header>
  );
}

function ShellBreadcrumb({ handle }: { handle: RouteHandle }) {
  const { projectId } = useParams();
  const page = handle.crumb?.() ?? null;
  if (handle.shell === 'platform') {
    return (
      <Crumbs
        root={<span className="truncate">{t('Platform Admin')}</span>}
        rootLabel={t('Platform Admin')}
        rootHref="/platform"
        page={page}
      />
    );
  }
  if (isNil(projectId)) return <Crumbs page={page} />;
  return (
    <Suspense fallback={null}>
      <ProjectCrumbs
        projectId={projectId}
        page={page}
        pageHref={
          handle.crumbHref && `/projects/${projectId}${handle.crumbHref}`
        }
      />
    </Suspense>
  );
}

function ProjectCrumbs({
  projectId,
  page,
  pageHref,
}: {
  projectId: string;
  page: string | null;
  pageHref?: string;
}) {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  return (
    <Crumbs
      page={page}
      pageHref={pageHref}
      rootHref={`/projects/${projectId}`}
      root={
        project && (
          <span className="relative flex min-w-0">
            <ApProjectDisplay
              title={getProjectName(project)}
              icon={project.icon}
              projectType={project.type}
              containerClassName="min-w-0"
              iconClassName="size-5"
              maxLengthToNotShowTooltip={Infinity}
            />
            {project.type === ProjectType.PERSONAL && <PrivateProjectLock />}
          </span>
        )
      }
      rootLabel={project ? getProjectName(project) : ''}
    />
  );
}

function PrivateProjectLock() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Lock className="absolute top-2.5 left-2.5 size-3 rounded-xs bg-gray-2 p-px" />
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start">
        <p>
          {t('This is your private project. Only you can see and access it.')}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function Crumbs({
  root,
  rootLabel = '',
  rootHref,
  page,
  pageHref,
}: {
  root?: ReactNode;
  rootLabel?: string;
  rootHref?: string;
  page: string | null;
  pageHref?: string;
}) {
  if (!root && !page) return null;
  return (
    <Breadcrumb
      aria-label={t('Location')}
      className="min-w-0 [view-transition-name:ap-header-crumbs]"
    >
      <BreadcrumbList className="flex-nowrap">
        {root && (
          <>
            <BreadcrumbItem
              className={cn('min-w-0', pageHref && 'max-w-2/5 shrink-0')}
            >
              {rootHref ? (
                <RootCrumb href={rootHref} label={rootLabel}>
                  {root}
                </RootCrumb>
              ) : (
                root
              )}
            </BreadcrumbItem>
            {page && (
              <BreadcrumbSeparator className="text-gray-8">
                /
              </BreadcrumbSeparator>
            )}
          </>
        )}
        {page && (
          <BreadcrumbItem className="shrink-0">
            {pageHref ? (
              <BreadcrumbLink
                asChild
                className="rounded-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50"
              >
                <Link to={pageHref}>{page}</Link>
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage className="font-medium">{page}</BreadcrumbPage>
            )}
          </BreadcrumbItem>
        )}
        {pageHref && (
          <>
            <BreadcrumbSeparator className="text-gray-8 [&:has(+li>[data-shell-crumb-slot]:empty)]:hidden">
              /
            </BreadcrumbSeparator>
            <BreadcrumbItem className="min-w-16">
              <ShellCrumbSlot />
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function RootCrumb({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: ReactNode;
}) {
  const [tipOpen, setTipOpen] = useState(false);
  const linkRef = useRef<HTMLAnchorElement>(null);
  return (
    <Tooltip
      open={tipOpen}
      onOpenChange={(next) => setTipOpen(next && isTruncated(linkRef.current))}
    >
      <TooltipTrigger asChild>
        <BreadcrumbLink
          asChild
          className="min-w-0 rounded-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50"
        >
          <Link ref={linkRef} to={href}>
            {children}
          </Link>
        </BreadcrumbLink>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

function isTruncated(element: HTMLElement | null): boolean {
  const text = element?.querySelector('.truncate');
  return !!text && text.scrollWidth > text.clientWidth;
}

function HeaderLink({
  href,
  icon,
  label,
}: {
  href: string;
  icon: ReactNode;
  label: string;
}) {
  const [tipOpen, setTipOpen] = useState(false);
  const labelRef = useRef<HTMLSpanElement>(null);
  return (
    <Tooltip
      open={tipOpen}
      onOpenChange={(next) =>
        setTipOpen(next && labelRef.current?.offsetParent === null)
      }
    >
      <TooltipTrigger asChild>
        <Button variant="ghost" size="sm" asChild>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
          >
            {icon}
            <span ref={labelRef} className="@max-[36rem]/header:hidden">
              {label}
            </span>
          </a>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

function AskAiButton() {
  const open = useChatPanel((s) => s.open);
  const conversationId = useChatPanel((s) => s.conversationId);
  const waiting = useChatWaiting() && !open;
  const gateId = useWaitingGateId(waiting);
  const glowKey = gateId && `${conversationId}:${gateId}`;
  const glowed =
    !glowKey ||
    safeStorage.read({ area: 'session', key: GLOWED_KEY }) === glowKey;
  const [tipOpen, setTipOpen] = useState(false);
  const hovered = useRef(false);
  useTabTitleMark(waiting);
  return (
    <Tooltip
      delayDuration={TOOLTIP_DELAY_MS}
      open={tipOpen}
      onOpenChange={(next) => setTipOpen(next && hovered.current)}
    >
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={open}
          aria-controls={chatLayoutUtils.PANEL_ID}
          aria-label={waiting ? chatWaitingLabel() : undefined}
          aria-keyshortcuts="Meta+J Control+J"
          data-waiting={waiting ? (glowed ? 'seen' : 'new') : undefined}
          onPointerEnter={() => {
            hovered.current = true;
          }}
          onPointerLeave={() => {
            hovered.current = false;
          }}
          onKeyUp={(event) => {
            if (event.key === 'Tab') setTipOpen(true);
          }}
          onAnimationEnd={(event) => {
            if (event.animationName !== 'ask-ai-glow' || !glowKey) return;
            safeStorage.write({
              area: 'session',
              key: GLOWED_KEY,
              value: glowKey,
            });
          }}
          onClick={() => useChatPanel.getState().setOpen(!open)}
          className={cn(
            'ask-ai ml-2 gap-1.5 font-medium transition-[color,box-shadow,padding] duration-(--dur-move) ease-(--ease-ap-out) motion-reduce:transition-[color,box-shadow]',
            waiting ? 'has-[>svg]:px-2.5' : 'has-[>svg]:px-4.75',
          )}
        >
          <span aria-hidden className="ask-ai-beam" />
          <ChatSparkIcon
            className="size-4"
            sparkClassName="fill-accent-9 stroke-accent-9"
          />
          {t('Ask AI')}
          <ChatWaitingDot waiting={waiting} />
        </Button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="end"
        className="flex max-w-80 items-center gap-2"
      >
        <span className="flex min-w-0 gap-1 whitespace-nowrap">
          {waiting ? <WaitingTip /> : open ? t('Close chat') : t('Open chat')}
        </span>
        <Shortcut
          variant="compact"
          shortcutKey="J"
          withCtrl
          className="shrink-0 rounded-sm bg-gray-1/15 px-1.5 text-gray-1"
        />
      </TooltipContent>
    </Tooltip>
  );
}

function WaitingTip() {
  const conversationId = useChatPanel((s) => s.conversationId);
  const { title } = useConversationTitle({ conversationId });
  if (!title) return t('Your chat is waiting for you');
  return (
    <Trans
      i18nKey="<chat>{title}</chat> is waiting for you"
      values={{ title }}
      components={{ chat: <span className="min-w-0 truncate" /> }}
    />
  );
}

function useTabTitleMark(waiting: boolean) {
  useEffect(() => {
    if (!waiting) return;
    const mark = () => {
      if (!document.title.startsWith(TAB_MARK)) {
        document.title = `${TAB_MARK}${document.title}`;
      }
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      if (document.title.startsWith(TAB_MARK)) {
        document.title = document.title.slice(TAB_MARK.length);
      }
    };
  }, [waiting]);
}

const DOCS_URL = 'https://activepieces.com/docs';
const CHANGELOG_URL = 'https://github.com/activepieces/activepieces/releases';
const TOOLTIP_DELAY_MS = 400;
const TAB_MARK = '● ';
const GLOWED_KEY = 'chat:waiting-glowed';
