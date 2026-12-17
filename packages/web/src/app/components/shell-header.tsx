import { t } from 'i18next';
import { BookOpen, Sparkles } from 'lucide-react';
import { ReactNode, Suspense, useEffect } from 'react';

import { Dot } from '@/components/custom/dot';
import { Shortcut } from '@/components/custom/shortcut';
import { ChatSparkIcon } from '@/components/icons/chat-spark';
import {
  Breadcrumb,
  BreadcrumbItem,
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
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { useChatWaiting } from '@/features/workspace/lib/use-chat-waiting';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import { RouteHandle } from '@/lib/shell-handle';
import { cn } from '@/lib/utils';

import { usePageTitle } from './page-title';

export function ShellHeader({ handle }: { handle: RouteHandle }) {
  const chatOn = useChatOn();
  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-3 pl-2 max-md:hidden">
      <ShellBreadcrumb handle={handle} />
      <div className="flex shrink-0 items-center gap-1">
        <HeaderLink href={DOCS_URL} icon={<BookOpen />} label={t('Docs')} />
        <HeaderLink
          href={CHANGELOG_URL}
          icon={<Sparkles />}
          label={t("What's new")}
        />
        {chatOn && handle.chat !== 'full' && <AskAiButton />}
      </div>
    </header>
  );
}

function ShellBreadcrumb({ handle }: { handle: RouteHandle }) {
  const page = usePageTitle((s) => s.title);
  if (handle.chat === 'full') return <Crumbs page={t('Chat')} />;
  if (handle.shell === 'platform') {
    return <Crumbs root={t('Platform Admin')} page={page} />;
  }
  return (
    <Suspense fallback={null}>
      <ProjectCrumbs
        page={handle.shell === 'builder' ? t('Automations') : page}
      />
    </Suspense>
  );
}

function ProjectCrumbs({ page }: { page: string | null }) {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  return (
    <Crumbs
      page={page}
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

function Crumbs({ root, page }: { root?: ReactNode; page: string | null }) {
  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {root && (
          <>
            <BreadcrumbItem className="min-w-0">{root}</BreadcrumbItem>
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
  const narrow = windowSizeHooks.useViewportWidth() < NARROW_WIDTH;
  const link = (
    <Button variant="ghost" size="sm" asChild>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={narrow ? label : undefined}
      >
        {icon}
        {!narrow && label}
      </a>
    </Button>
  );
  if (!narrow) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

function AskAiButton() {
  const open = useChatPanel((s) => s.open);
  const waiting = useChatWaiting() && !open;
  useTabTitleMark(waiting);
  return (
    <Tooltip delayDuration={TOOLTIP_DELAY_MS}>
      <TooltipTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={open}
          aria-label={
            waiting ? t('Ask AI, your chat is waiting for you') : undefined
          }
          aria-keyshortcuts="Meta+J Control+J"
          data-waiting={waiting || undefined}
          onClick={() => useChatPanel.getState().setOpen(!open)}
          className={cn(
            'ask-ai ml-1 font-medium',
            waiting && 'ring-3 ring-accent-9/10',
          )}
        >
          <ChatSparkIcon
            strokeWidth={1.75}
            sparkClassName="fill-accent-9 stroke-accent-9"
          />
          {t('Ask AI')}
          {waiting && <Dot aria-hidden className="bg-accent-9" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="end"
        className="flex items-center gap-2"
      >
        {waiting ? <WaitingTip /> : open ? t('Close chat') : t('Open chat')}
        <Shortcut
          variant="compact"
          shortcutKey="J"
          withCtrl
          className="rounded-sm bg-gray-1/15 px-1.5 text-gray-1"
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
const NARROW_WIDTH = 1100;
const TOOLTIP_DELAY_MS = 400;
const TAB_MARK = '● ';
