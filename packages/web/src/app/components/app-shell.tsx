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
import { projectCollectionUtils } from '@/features/projects';
import { templatesHooks } from '@/features/templates';
import { chatLayoutUtils } from '@/features/workspace/lib/chat-layout';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { layoutMove } from '@/features/workspace/lib/layout-move';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { useSessionProjectId } from '@/hooks/use-session-project-id';
import { authenticationSession } from '@/lib/authentication-session';
import { errorReporting } from '@/lib/error-reporting';
import { RouteHandle, useShellMatch } from '@/lib/shell-handle';
import { cn } from '@/lib/utils';

import { AllowOnlyLoggedInUserOnlyGuard } from './allow-logged-in-user-only-guard';
import {
  ChatContentColumn,
  PageSkeleton,
} from './chat-panel/chat-content-column';
import {
  ChatPanel,
  useChatSheet,
  useChatWidth,
} from './chat-panel/chat-window';
import { floatMove } from './chat-panel/use-float-move';
import { GlobalSearchProvider } from './global-search/global-search-context';
import { ProjectDashboardLayoutHeader } from './project-layout/project-dashboard-layout-header';
import { ShellHeader, useShellHeaderShown } from './shell-header';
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
  const projectId = useSessionProjectId();
  const isPlatformAdmin = useIsPlatformAdmin();
  const isPlatform = handle.shell === 'platform';
  const isBuilder = handle.shell === 'builder';
  useEffect(() => layoutMove.watchKeyPresses(), []);
  const headerShown = useShellHeaderShown(handle) && !embedded;
  const headerProjectId =
    handle.projectHeader === true && !isNil(projectId) && projectId !== ''
      ? projectId
      : null;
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
        <BehindChatSheet>
          <AppSidebar mode={isPlatform ? 'platform' : 'app'} />
        </BehindChatSheet>
        <div
          className={cn(
            'flex h-svh flex-1 min-w-0',
            !isPlatform && 'md:will-change-transform',
            !embedded && 'max-md:h-auto max-md:min-h-0',
          )}
        >
          <SidebarInset className="flex flex-col h-full overflow-hidden bg-gray-2">
            <ShellFrame
              handle={handle}
              embedded={embedded}
              headerShown={headerShown}
            >
              <div
                data-page-card=""
                className={cn(
                  'relative flex min-h-0 flex-1 overflow-clip [view-transition-name:ap-card]',
                  isPlatform ? 'bg-(--admin-page)' : 'bg-gray-1',
                  !embedded && 'rounded-xl shadow-panel border',
                  embedded && isBuilder && 'border-l',
                )}
              >
                {chatOn && (
                  <ErrorBoundary
                    fallbackRender={({ resetErrorBoundary }) => (
                      <ChatPanelError
                        onRetry={resetErrorBoundary}
                        onClose={() => {
                          useChatPanel.getState().closeAfterError();
                          resetErrorBoundary();
                        }}
                      />
                    )}
                    onError={(error, info) =>
                      errorReporting.report({
                        error,
                        componentStack: info.componentStack,
                        source: 'react-error-boundary',
                      })
                    }
                  >
                    <ChatPanel pageRootRef={shellRef} />
                  </ErrorBoundary>
                )}
                <ChatContentColumn>
                  {!isBuilder && <SelfServeTrialEndingAlert />}
                  {!isNil(headerProjectId) && (
                    <ProjectHeader projectId={headerProjectId} />
                  )}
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
            </ShellFrame>
          </SidebarInset>
        </div>
      </div>
      {edition !== ApEdition.COMMUNITY && <ManagePlanDialog />}
      <SelfServeTrialDialog />
    </GlobalSearchProvider>
  );
}

function BehindChatSheet({ children }: { children: React.ReactNode }) {
  const sheet = useChatWidth() === 'sheet';
  return (
    <div className="contents" inert={sheet}>
      {children}
    </div>
  );
}

function ShellFrame({
  handle,
  embedded,
  headerShown,
  children,
}: {
  handle: RouteHandle;
  embedded: boolean;
  headerShown: boolean;
  children: React.ReactNode;
}) {
  const chatWidth = useChatWidth();
  const dockPreview = useChatPanel((s) => s.dockPreview);
  const tight =
    handle.shell === 'builder' &&
    chatWidth !== 'left' &&
    chatWidth !== 'right' &&
    dockPreview === null;
  return (
    <div
      data-shell-inset
      className={cn(
        'relative flex-1 flex flex-col overflow-hidden',
        !embedded &&
          (tight
            ? 'px-1.5 pb-1.5 max-md:pt-1.5'
            : 'pr-2 pb-3 max-md:pl-2 max-md:pt-2'),
        !embedded && !headerShown && (tight ? 'md:pt-1.5' : 'md:pt-3'),
      )}
    >
      {headerShown && <ShellHeader handle={handle} tight={tight} />}
      {children}
    </div>
  );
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
  const anchor = useChatPanel((s) => s.floatAnchor);
  const size = useChatPanel((s) => s.floatSize);
  const ref = useRef<HTMLDivElement>(null);
  const floating = chatWidth === 'floating';
  const bounds = floatMove.useFloatBounds({ panelRef: ref, enabled: floating });
  const rect = bounds && chatLayoutUtils.floatRectFor({ anchor, size, bounds });
  const top = (
    anchor ?? chatLayoutUtils.FLOAT_DEFAULT_ANCHOR
  ).corner.startsWith('top');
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
      ref={ref}
      role="alert"
      style={
        floating && rect && bounds
          ? {
              left: rect.x,
              width: rect.w,
              ...(top
                ? { top: rect.y }
                : { bottom: bounds.height - rect.y - rect.h }),
            }
          : undefined
      }
      className={cn(
        'flex shrink-0 flex-col items-start gap-3 bg-gray-1 p-4',
        chatWidth === 'full' ? 'flex-1' : 'w-72',
        floating &&
          'absolute z-50 rounded-xl border bg-panel shadow-lg dark:border-gray-7',
        floating && !rect && 'invisible',
        chatWidth === 'right' && 'order-last border-l',
        chatWidth !== 'right' &&
          chatWidth !== 'full' &&
          chatWidth !== 'floating' &&
          'border-r',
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

function ProjectHeader({ projectId }: { projectId: string }) {
  const hasAccess = projectCollectionUtils.useHasAccessToProject(projectId);
  if (!hasAccess) return null;
  authenticationSession.switchToProject(projectId);
  return <ProjectDashboardLayoutHeader key={projectId} />;
}

const PAGE_CLASS: Record<RouteHandle['shell'], string> = {
  project: 'flex-1 overflow-auto',
  builder: 'flex min-h-0 flex-1 flex-col',
  platform: 'flex flex-col flex-1 overflow-auto [scrollbar-gutter:stable]',
};

type ShellVariant = 'shell' | 'bare';
