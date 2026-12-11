import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  InviteRewardSurface,
  TemplateType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { RefreshCw, X } from 'lucide-react';
import React, {
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { RouteLoadingBar } from '@/components/custom/route-loading-bar';
import { useEmbedding } from '@/components/providers/embed-provider';
import { SocketProvider } from '@/components/providers/socket-provider';
import { Button } from '@/components/ui/button';
import { SidebarInset } from '@/components/ui/sidebar-shadcn';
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
import { useRememberLastPage } from '@/features/settings-nav';
import { templatesHooks } from '@/features/templates';
import { layoutMove } from '@/features/workspace/lib/layout-move';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { errorReporting } from '@/lib/error-reporting';
import { pageColumnUtils } from '@/lib/page-column-utils';
import { RouteHandle, useShellMatch } from '@/lib/shell-handle';
import { cn } from '@/lib/utils';

import { AllowOnlyLoggedInUserOnlyGuard } from './allow-logged-in-user-only-guard';
import { GlobalSearchProvider } from './global-search/global-search-context';
import { LegacySettingsLinkRedirect } from './project-settings/legacy-settings-link';
import {
  AssistantColumn,
  AssistantFab,
  AssistantSheet,
  useAssistantShortcut,
} from './shell/assistant-column';
import { PhoneTabBar } from './shell/phone-tab-bar';
import { useAssistantInSharedColumn } from './shell/right-column';
import { ShellHeader } from './shell/shell-header';
import { AppSidebar, ShellSidebarProvider } from './sidebar/app-sidebar';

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
  const assistantAvailable = useAssistantAvailable();
  const phone = windowSizeHooks.useIsPhone();
  const isPlatformAdmin = useIsPlatformAdmin();
  const isPlatform = handle.shell === 'platform';
  const isBuilder = handle.shell === 'builder';
  const isProject = handle.shell === 'project';
  const pageRef = usePageScrollReset();
  const assistantInBuilderColumn = useAssistantInSharedColumn() && isBuilder;
  useAssistantShortcut(assistantAvailable && !embedded);
  useEffect(() => layoutMove.watchKeyPresses(), []);
  useRememberLastPage();

  if (isPlatform && !isPlatformAdmin) {
    return <Navigate to="/" replace />;
  }

  const showHeader = isProject && !embedded;
  const showTabs = isProject && !embedded && phone;
  const showAssistant = assistantAvailable && !embedded;

  return (
    <GlobalSearchProvider>
      <ShellSidebarProvider>
        <div className="flex h-svh w-full overflow-hidden max-md:flex-col">
          {!isBuilder && (
            <AppSidebar
              mode={
                isPlatform
                  ? 'platform'
                  : handle.sidebar === 'settings'
                  ? 'settings'
                  : 'app'
              }
            />
          )}
          <SidebarInset className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-gray-2">
            <div
              className={cn(
                'relative flex min-h-0 flex-1 flex-col overflow-hidden',
                !embedded &&
                  (isBuilder
                    ? 'p-1.5'
                    : 'pt-3 pr-2 pb-3 max-md:p-0 max-md:pt-2'),
              )}
            >
              <div
                className={cn(
                  'relative flex h-full overflow-clip',
                  isPlatform ? 'bg-(--admin-page)' : 'bg-panel',
                  !embedded &&
                    'rounded-xl border border-gray-6 max-md:rounded-b-none max-md:border-x-0 max-md:border-b-0',
                  embedded && isBuilder && 'border-l',
                )}
              >
                <div
                  id={pageColumnUtils.ID}
                  className="relative isolate flex min-w-0 flex-1 flex-col overflow-hidden"
                >
                  {showHeader && <ShellHeader />}
                  {!isBuilder && <SelfServeTrialEndingAlert />}
                  {isProject && <LegacySettingsLinkRedirect />}
                  {isProject && <ProjectCreditsAlert />}
                  <div
                    ref={pageRef}
                    className={cn('relative', PAGE_CLASS[handle.shell])}
                  >
                    <Suspense fallback={<RouteLoadingBar />}>
                      <Outlet />
                    </Suspense>
                  </div>
                </div>
                {showAssistant && !phone && !assistantInBuilderColumn && (
                  <AssistantBoundary>
                    <AssistantColumn />
                  </AssistantBoundary>
                )}
              </div>
            </div>
          </SidebarInset>
          {showTabs && <PhoneTabBar />}
        </div>
        {showAssistant && phone && (
          <AssistantBoundary>
            <AssistantSheet />
            {showTabs && <AssistantFab />}
          </AssistantBoundary>
        )}
      </ShellSidebarProvider>
      {edition !== ApEdition.COMMUNITY && <ManagePlanDialog />}
      <SelfServeTrialDialog />
    </GlobalSearchProvider>
  );
}

function AssistantBoundary({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary
      fallbackRender={({ resetErrorBoundary }) => (
        <AssistantPanelError
          onRetry={resetErrorBoundary}
          onClose={() => {
            useAssistantPanel.getState().setOpen(false);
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
      {children}
    </ErrorBoundary>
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

export function AssistantPanelError({
  onRetry,
  onClose,
}: {
  onRetry: () => void;
  onClose: () => void;
}) {
  const open = useAssistantPanel((s) => s.open);
  if (!open) return null;
  return (
    <div
      role="alert"
      className="flex w-72 shrink-0 flex-col items-start gap-3 border-l border-gray-6 bg-panel p-4"
    >
      <p className="text-sm text-gray-11">
        {t("Assistant couldn't load. Your chats are safe.")}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="size-4" />
          {t('Try again')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="size-4" />
          {t('Close')}
        </Button>
      </div>
    </div>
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
