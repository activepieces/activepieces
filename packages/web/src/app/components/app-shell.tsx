import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  InviteRewardSurface,
  TemplateType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { RefreshCw, X } from 'lucide-react';
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { useEmbedding } from '@/components/providers/embed-provider';
import { SocketProvider } from '@/components/providers/socket-provider';
import { Button } from '@/components/ui/button';
import { SidebarInset } from '@/components/ui/sidebar-shadcn';
import { AssistantPanel } from '@/features/assistant/assistant-panel';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import {
  CreditsUsageAlert,
  ManagePlanDialog,
  SelfServeTrialDialog,
  SelfServeTrialEndingAlert,
} from '@/features/billing';
import {
  InviteRewardButton,
  InviteRewardNotifier,
  useInviteOffer,
} from '@/features/members';
import { templatesHooks } from '@/features/templates';
import { layoutMove } from '@/features/workspace/lib/layout-move';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { RouteHandle, useShellMatch } from '@/lib/shell-handle';
import { cn } from '@/lib/utils';

import { AllowOnlyLoggedInUserOnlyGuard } from './allow-logged-in-user-only-guard';
import {
  ChatContentColumn,
  PageSkeleton,
} from './chat-panel/chat-content-column';
import { ChatNotch } from './chat-panel/chat-notch';
import { notchClearanceStyle } from './chat-panel/chat-notch-clearance';
import { useChatSheet, useChatWidth } from './chat-panel/chat-window';
import { useNotchShown } from './chat-panel/use-notch-shown';
import { GlobalSearchProvider } from './global-search/global-search-context';
import { LegacySettingsLinkRedirect } from './project-settings/legacy-settings-link';
import { AppSidebar } from './sidebar/app-sidebar';

export function AppShellRoute() {
  const { handle, templateId } = useShellMatch();
  const loggedIn = authenticationSession.isLoggedIn();
  const variant = useShellVariant({
    templateId: loggedIn ? templateId : undefined,
  });
  if (variant === 'loading') {
    return <RouteLoadingBar />;
  }
  if (variant === 'bare' || (handle.allowAnonymous && !loggedIn)) {
    return <BarePage />;
  }
  return (
    <AllowOnlyLoggedInUserOnlyGuard>
      <SocketProvider>
        <AppShell handle={handle} />
      </SocketProvider>
    </AllowOnlyLoggedInUserOnlyGuard>
  );
}

function useShellVariant({
  templateId,
}: {
  templateId: string | undefined;
}): ShellVariant | 'loading' {
  const { data: template, isPending } = templatesHooks.useTemplate(templateId);
  const [settled, setSettled] = useState<ShellVariant | null>(null);
  const variant: ShellVariant | null = isNil(templateId)
    ? 'shell'
    : isPending
    ? null
    : template?.type === TemplateType.SHARED
    ? 'bare'
    : 'shell';
  if (variant !== null && variant !== settled) {
    setSettled(variant);
  }
  return variant ?? settled ?? 'loading';
}

function BarePage() {
  return (
    <Suspense fallback={<RouteLoadingBar />}>
      <Outlet />
    </Suspense>
  );
}

function AppShell({ handle }: { handle: RouteHandle }) {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const embedded = useEmbedding().embedState.isEmbedded;
  const chatOn = useChatOn();
  const assistantOn = useAssistantAvailable() && !embedded;
  const assistantOpen = useAssistantPanel((s) => s.open);
  const assistantWidth = useAssistantPanel((s) => s.width);
  useAssistantToggleKey(assistantOn);
  const isPlatformAdmin = useIsPlatformAdmin();
  const isPlatform = handle.shell === 'platform';
  const isBuilder = handle.shell === 'builder';
  const chatWidth = useChatWidth();
  const notchShown = useNotchShown();
  useEffect(() => layoutMove.watchKeyPresses(), []);
  const tightInset = isBuilder && chatWidth !== 'left' && chatWidth !== 'right';
  const pageRef = usePageScrollReset();
  const shellRef = useRef<HTMLDivElement>(null);

  if (handle.chat === 'full' && !chatOn) {
    return <Navigate to="/" replace />;
  }

  if (isPlatform && !isPlatformAdmin) {
    return <Navigate to="/" replace />;
  }

  return (
    <GlobalSearchProvider>
      <div
        ref={shellRef}
        className={cn(
          'flex h-full w-full overflow-hidden',
          !embedded && 'max-md:h-svh max-md:flex-col',
        )}
      >
        {!isBuilder && (
          <div className="contents" inert={chatWidth === 'sheet'}>
            <AppSidebar mode={isPlatform ? 'platform' : 'app'} />
          </div>
        )}
        <div
          className={cn(
            'flex h-svh flex-1 min-w-0',
            !isPlatform && 'md:will-change-transform',
            !embedded && 'max-md:h-auto max-md:min-h-0',
          )}
        >
          <SidebarInset className="flex flex-col h-full overflow-hidden bg-gray-2">
            <div
              style={notchClearanceStyle(notchShown)}
              className={cn(
                'relative flex-1 flex flex-col overflow-hidden',
                !embedded &&
                  (tightInset
                    ? 'p-1.5'
                    : 'pr-2 pt-3 pb-3 max-md:pl-2 max-md:pt-2'),
              )}
            >
              <div
                className={cn(
                  'relative flex h-full overflow-clip [view-transition-name:ap-card]',
                  isPlatform ? 'bg-(--admin-page)' : 'bg-panel',
                  !embedded && 'rounded-xl border border-gray-6',
                  embedded && isBuilder && 'border-l',
                )}
              >
                {assistantOn && assistantOpen && (
                  <div
                    className="order-last flex shrink-0 flex-col border-l border-gray-6 max-md:fixed max-md:inset-0 max-md:z-50 max-md:w-auto!"
                    style={{ width: assistantWidth }}
                  >
                    <ErrorBoundary
                      fallbackRender={({ resetErrorBoundary }) => (
                        <ChatPanelError
                          onRetry={resetErrorBoundary}
                          onClose={() => {
                            useAssistantPanel.getState().setOpen(false);
                            resetErrorBoundary();
                          }}
                        />
                      )}
                    >
                      <AssistantPanel />
                    </ErrorBoundary>
                  </div>
                )}
                <ChatContentColumn>
                  {!isBuilder && <SelfServeTrialEndingAlert />}
                  {handle.shell === 'project' && <LegacySettingsLinkRedirect />}
                  {handle.shell === 'project' && <ProjectCreditsAlert />}
                  <div
                    ref={pageRef}
                    className={cn('relative', PAGE_CLASS[handle.shell])}
                  >
                    <Suspense fallback={<PageFallback />}>
                      <Outlet />
                    </Suspense>
                  </div>
                </ChatContentColumn>
              </div>
              {assistantOn && !assistantOpen && (
                <ChatNotch
                  className={
                    isBuilder ? 'bottom-1.5 left-1.5' : 'bottom-3 left-0'
                  }
                />
              )}
            </div>
          </SidebarInset>
        </div>
      </div>
      {edition !== ApEdition.COMMUNITY && <ManagePlanDialog />}
      <SelfServeTrialDialog />
    </GlobalSearchProvider>
  );
}

function useAssistantToggleKey(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'j'
      ) {
        event.preventDefault();
        useAssistantPanel.getState().toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

function usePageScrollReset() {
  const { pathname } = useLocation();
  const pageRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (pageRef.current) pageRef.current.scrollTop = 0;
  }, [pathname]);
  return pageRef;
}

export function ChatPanelError({
  onRetry,
  onClose,
}: {
  onRetry: () => void;
  onClose: () => void;
}) {
  const chatWidth = useChatWidth();
  const navigate = useNavigate();
  const { key } = useLocation();
  const sheet = useChatSheet();
  if (chatWidth === 'closed') return null;
  const close = () => {
    if (chatWidth === 'sheet') sheet.hide();
    onClose();
    if (chatWidth !== 'full') return;
    if (key === 'default') {
      navigate('/');
    } else {
      navigate(-1);
    }
  };
  return (
    <div
      role="alert"
      className={cn(
        'flex shrink-0 flex-col items-start gap-3 bg-gray-1 p-4',
        chatWidth === 'full' ? 'flex-1' : 'w-72',
        chatWidth === 'right' && 'order-last border-l',
        chatWidth !== 'right' && chatWidth !== 'full' && 'border-r',
      )}
    >
      <p className="text-sm text-gray-11">
        {t("Chat couldn't load. Your chats are safe.")}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="size-4" />
          {t('Try again')}
        </Button>
        <Button variant="ghost" size="sm" onClick={close}>
          <X className="size-4" />
          {t('Close')}
        </Button>
      </div>
    </div>
  );
}

function PageFallback() {
  const chatWidth = useChatWidth();
  const besideChat = chatWidth === 'left' || chatWidth === 'right';
  return (
    <>
      <RouteLoadingBar />
      {besideChat && <PageSkeleton />}
    </>
  );
}

function ProjectCreditsAlert() {
  const inviteOffer = useInviteOffer(InviteRewardSurface.CREDITS_ALERT);
  return (
    <>
      <CreditsUsageAlert
        extraAction={<InviteRewardButton offer={inviteOffer} />}
      />
      {inviteOffer.dialog}
      <InviteRewardNotifier />
    </>
  );
}

const PAGE_CLASS: Record<RouteHandle['shell'], string> = {
  project: 'flex-1 overflow-auto',
  builder: 'flex min-h-0 flex-1 flex-col',
  platform: 'flex flex-col flex-1 overflow-auto [scrollbar-gutter:stable]',
};

type ShellVariant = 'shell' | 'bare';
