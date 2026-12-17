import { isNil } from '@activepieces/core-utils';
import { ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { BookOpen, Megaphone } from 'lucide-react';
import { ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Dot } from '@/components/custom/dot';
import { Shortcut } from '@/components/custom/shortcut';
import { ChatSparkIcon } from '@/components/icons/chat-spark';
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
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import {
  useChatWaiting,
  useWaitingGateId,
} from '@/features/workspace/lib/use-chat-waiting';
import { flagsHooks } from '@/hooks/flags-hooks';
import { safeStorage } from '@/lib/safe-storage';
import { RouteHandle } from '@/lib/shell-handle';

export function ShellHeader({ handle }: { handle: RouteHandle }) {
  const chatOn = useChatOn();
  const { data: showCommunity } = flagsHooks.useFlag<boolean>(
    ApFlagId.SHOW_COMMUNITY,
  );
  return (
    <header className="@container/header flex h-13 shrink-0 items-center gap-3 pr-0.75 pb-1 pl-2 max-md:hidden">
      {handle.shell !== 'builder' && <ShellBreadcrumb handle={handle} />}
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
      <Crumbs root={t('Platform Admin')} rootHref="/platform" page={page} />
    );
  }
  if (isNil(projectId)) return <Crumbs page={page} />;
  return (
    <Suspense fallback={null}>
      <ProjectCrumbs projectId={projectId} page={page} />
    </Suspense>
  );
}

function ProjectCrumbs({
  projectId,
  page,
}: {
  projectId: string;
  page: string | null;
}) {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  return (
    <Crumbs
      page={page}
      rootHref={`/projects/${projectId}`}
      root={
        project && (
          <ApProjectDisplay
            title={getProjectName(project)}
            icon={project.icon}
            projectType={project.type}
            containerClassName="min-w-0"
            iconClassName="size-5"
          />
        )
      }
    />
  );
}

function Crumbs({
  root,
  rootHref,
  page,
}: {
  root?: ReactNode;
  rootHref?: string;
  page: string | null;
}) {
  if (!root && !page) return null;
  return (
    <Breadcrumb className="min-w-0 [view-transition-name:ap-header-crumbs]">
      <BreadcrumbList className="flex-nowrap">
        {root && (
          <>
            <BreadcrumbItem className="min-w-0">
              {rootHref ? (
                <BreadcrumbLink asChild className="min-w-0">
                  <Link to={rootHref}>{root}</Link>
                </BreadcrumbLink>
              ) : (
                root
              )}
            </BreadcrumbItem>
            {page && <BreadcrumbSeparator>/</BreadcrumbSeparator>}
          </>
        )}
        {page && (
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="truncate font-medium">
              {page}
            </BreadcrumbPage>
          </BreadcrumbItem>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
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
          aria-label={
            waiting ? t('Ask AI, your chat is waiting for you') : undefined
          }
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
          className="ask-ai ml-1 font-medium"
        >
          <span className="relative flex">
            <ChatSparkIcon
              strokeWidth={1.75}
              spark={!waiting}
              sparkClassName="fill-accent-9 stroke-accent-9"
            />
            {waiting && (
              <Dot
                aria-hidden
                className="absolute top-0 left-2.25 bg-accent-9"
              />
            )}
          </span>
          {t('Ask AI')}
        </Button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="end"
        className="flex max-w-80 items-center gap-2"
      >
        <span className="truncate">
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
  return title
    ? t('{title} is waiting for you', { title })
    : t('Your chat is waiting for you');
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
