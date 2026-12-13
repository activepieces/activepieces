import { ApEdition, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ChevronsUpDown,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from 'lucide-react';
import React, { ComponentType, useRef } from 'react';
import { Link } from 'react-router-dom';

import { Shortcut } from '@/components/custom/shortcut';
import {
  ChevronLeftIcon,
  ChevronLeftIconHandle,
} from '@/components/icons/chevron-left';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  EnterprisePlanIndicator,
  SidebarUsageLimits,
} from '@/features/billing';
import { InviteRewardCard } from '@/features/members';
import { PlatformSwitcher } from '@/features/projects';
import { useRailOpenState } from '@/features/workspace/lib/rail-collapsed';
import { useChatEnabled } from '@/features/workspace/lib/use-chat-on';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { determineDefaultRoute } from '@/lib/route-utils';
import { cn } from '@/lib/utils';

import { useGlobalSearch } from '../global-search/global-search-context';

import { AppNav, PlatformAdminNavItem } from './app-nav';
import { MobileSidebarBar } from './mobile-sidebar-bar';
import { PlatformNav } from './platform';
import { sidebarStyles } from './sidebar-styles';
import { SidebarUser } from './sidebar-user';

export function AppSidebar({ mode }: { mode: AppSidebarMode }) {
  const { embedState } = useEmbedding();
  const rail = useRailOpenState();
  const isPlatform = mode === 'platform';
  const isHidden =
    !isPlatform && (embedState.isEmbedded || embedState.hideSideNav);

  if (isHidden) {
    return null;
  }

  return (
    <SidebarProvider
      open={rail.open}
      onOpenChange={rail.onOpenChange}
      keyboardShortcut
      shortcutIgnoresEditable
      className="contents"
      style={SIDEBAR_STYLE}
    >
      <TooltipProvider delayDuration={300}>
        <MobileSidebarBar />
        <Sidebar collapsible="icon" className="border-r-0">
          {mode === 'app' ? <AppHeader /> : <PlatformHeader />}
          <SidebarContent
            className={cn(
              sidebarStyles.scrollArea,
              'group-data-[collapsible=icon]:overflow-y-auto',
              isPlatform && sidebarStyles.fadeBottom,
            )}
          >
            {mode === 'app' ? <AppNav /> : <PlatformNav />}
          </SidebarContent>
          <SidebarFooter className="gap-1 overflow-hidden">
            {mode === 'app' ? <AppFooterExtras /> : <PlatformFooterExtras />}
            <SidebarUser />
          </SidebarFooter>
        </Sidebar>
      </TooltipProvider>
    </SidebarProvider>
  );
}

function AppHeader() {
  const branding = flagsHooks.useWebsiteBranding();
  const { embedState } = useEmbedding();
  const { state, isMobile, toggleSidebar } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const closeMobileSheet = useCloseMobileSheet();
  const openSearch = useOpenSearch();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { platform: currentPlatform } = platformHooks.useCurrentPlatform();
  const showSwitcher = edition === ApEdition.CLOUD && !embedState.isEmbedded;

  const logo = (
    <img
      src={branding.logos.logoIconUrl}
      alt=""
      className="size-5 max-w-none shrink-0"
      draggable={false}
    />
  );
  const brandName = (
    <span className={sidebarStyles.labelFade}>
      {showSwitcher
        ? currentPlatform?.name ?? t('platform')
        : branding.websiteName}
    </span>
  );

  const brandButton =
    showSwitcher && !collapsed ? (
      <PlatformSwitcher>
        <SidebarMenuButton className={BRAND_BUTTON}>
          {logo}
          <span
            className={cn('min-w-0 flex-1 truncate', sidebarStyles.labelFade)}
          >
            {currentPlatform?.name ?? t('platform')}
          </span>
          <ChevronsUpDown className="text-gray-9" />
        </SidebarMenuButton>
      </PlatformSwitcher>
    ) : collapsed ? (
      <SidebarMenuButton
        className={BRAND_BUTTON}
        tooltip={tooltipWithShortcut({
          label: t('Open sidebar'),
          shortcutKey: 'B',
        })}
        aria-label={t('Open sidebar')}
        aria-expanded={false}
        onClick={toggleSidebar}
      >
        {logo}
        {brandName}
      </SidebarMenuButton>
    ) : (
      <SidebarMenuButton asChild className={BRAND_BUTTON}>
        <Link
          to="/"
          onClick={(event) => {
            if (event.detail > 1) {
              event.preventDefault();
              return;
            }
            closeMobileSheet();
          }}
        >
          {logo}
          {brandName}
        </Link>
      </SidebarMenuButton>
    );

  return (
    <SidebarHeader className="gap-0 overflow-hidden">
      <SidebarMenu>
        <SidebarMenuItem>
          {brandButton}
          <HeaderActions openSearch={openSearch} />
        </SidebarMenuItem>
      </SidebarMenu>
      {openSearch && (
        <CollapsedOnlyRow>
          <SearchRailButton onClick={openSearch} />
        </CollapsedOnlyRow>
      )}
    </SidebarHeader>
  );
}

function PlatformHeader() {
  const chatOn = useChatEnabled();
  const { checkAccess } = useAuthorization();
  const { toggleSidebar } = useSidebar();
  const openSearch = useOpenSearch();
  const chevronRef = useRef<ChevronLeftIconHandle>(null);
  const defaultRoute = determineDefaultRoute({
    checkAccess,
    chatEnabled: chatOn,
  });

  return (
    <SidebarHeader className="gap-0 overflow-hidden">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            asChild
            tooltip={t('Back to app')}
            className={cn(
              openSearch ? 'pr-18' : 'pr-10',
              'group-data-[collapsible=icon]:pr-2',
            )}
          >
            <Link
              to={defaultRoute}
              onMouseEnter={() => chevronRef.current?.startAnimation()}
              onMouseLeave={() => chevronRef.current?.stopAnimation()}
            >
              <ChevronLeftIcon ref={chevronRef} className="size-4" size={16} />
              <span className={sidebarStyles.labelFade}>
                {t('Back to app')}
              </span>
            </Link>
          </SidebarMenuButton>
          <HeaderActions openSearch={openSearch} />
        </SidebarMenuItem>
        <SidebarMenuItem className="hidden group-data-[collapsible=icon]:block">
          <SidebarMenuButton
            tooltip={tooltipWithShortcut({
              label: t('Open sidebar'),
              shortcutKey: 'B',
            })}
            aria-label={t('Open sidebar')}
            aria-expanded={false}
            className="text-gray-11"
            onClick={toggleSidebar}
          >
            <PanelLeftOpen />
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
      {openSearch && (
        <CollapsedOnlyRow>
          <SearchRailButton onClick={openSearch} />
        </CollapsedOnlyRow>
      )}
    </SidebarHeader>
  );
}

function SearchRailButton({ onClick }: { onClick: () => void }) {
  return (
    <SidebarMenuButton
      tooltip={tooltipWithShortcut({ label: t('Search'), shortcutKey: 'K' })}
      aria-label={t('Search')}
      className="text-gray-11"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <Search />
    </SidebarMenuButton>
  );
}

function useCloseMobileSheet() {
  const { isMobile, setOpenMobile } = useSidebar();

  return () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
}

function useOpenSearch() {
  const { setOpen } = useGlobalSearch();
  const { embedState } = useEmbedding();
  const closeMobileSheet = useCloseMobileSheet();

  if (embedState.hideGlobalSearch) {
    return null;
  }

  return () => {
    closeMobileSheet();
    setOpen(true);
  };
}

function tooltipWithShortcut({
  label,
  shortcutKey,
}: {
  label: string;
  shortcutKey: string;
}): React.ComponentProps<typeof TooltipContent> {
  return {
    className: 'flex items-center gap-2',
    children: (
      <>
        {label}{' '}
        <Shortcut
          variant="compact"
          shortcutKey={shortcutKey}
          withCtrl
          className="whitespace-nowrap text-gray-1/65"
        />
      </>
    ),
  };
}

function HeaderActions({ openSearch }: { openSearch: (() => void) | null }) {
  const { state, isMobile, toggleSidebar } = useSidebar();

  return (
    <div
      inert={state === 'collapsed' && !isMobile}
      className="absolute top-0 left-[calc(var(--sidebar-width)-1rem-4.125rem)] flex w-[4.125rem] items-center justify-end gap-0.5 transition-opacity duration-(--dur-fast) ease-(--ease-ap-out) group-data-[collapsible=icon]:opacity-0 motion-reduce:transition-none"
    >
      {openSearch && (
        <HeaderIconButton
          label={t('Search')}
          shortcutKey="K"
          icon={Search}
          onClick={openSearch}
        />
      )}
      <HeaderIconButton
        label={t('Close sidebar')}
        shortcutKey="B"
        icon={PanelLeftClose}
        onClick={toggleSidebar}
      />
    </div>
  );
}

function CollapsedOnlyRow({ children }: { children: React.ReactNode }) {
  const { state, isMobile } = useSidebar();

  return (
    <div
      inert={state === 'expanded' || isMobile}
      className={sidebarStyles.showWhenCollapsed}
    >
      <div className="min-h-0 overflow-hidden">
        <SidebarMenu className="pt-1">
          <SidebarMenuItem>{children}</SidebarMenuItem>
        </SidebarMenu>
      </div>
    </div>
  );
}

function AppFooterExtras() {
  const { state, isMobile } = useSidebar();

  return (
    <>
      <div
        inert={state === 'collapsed' && !isMobile}
        className={cn(
          sidebarStyles.hideWhenCollapsed,
          '[@media(max-height:600px)]:hidden',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-2 w-[calc(var(--sidebar-width)-1rem)]">
            <InviteRewardCard />
            <SidebarUsageLimits />
          </div>
        </div>
      </div>
      <PlatformAdminNavItem />
    </>
  );
}

function PlatformFooterExtras() {
  return (
    <>
      <SidebarSeparator className="mx-2 my-1" />
      <EnterprisePlanIndicator />
    </>
  );
}

function HeaderIconButton({
  label,
  shortcutKey,
  icon: Icon,
  onClick,
}: {
  label: string;
  shortcutKey: string;
  icon: ComponentType<{ className?: string }>;
  onClick: () => void;
}) {
  const { isMobile } = useSidebar();
  const button = (
    <Button
      variant="ghost"
      size="icon"
      className="size-8 shrink-0 rounded-md text-gray-11 hover:bg-gray-4 hover:text-gray-12"
      onClick={onClick}
      aria-label={label}
    >
      <Icon className="size-4" />
    </Button>
  );

  if (isMobile) {
    return button;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent
        side="right"
        {...tooltipWithShortcut({ label, shortcutKey })}
      />
    </Tooltip>
  );
}

const BRAND_BUTTON =
  'px-1.5 pr-18 font-medium group-data-[collapsible=icon]:pr-1.5';

const SIDEBAR_STYLE: React.CSSProperties & {
  '--sidebar-width': string;
  '--sidebar-width-icon': string;
} = {
  '--sidebar-width': '15.5rem',
  '--sidebar-width-icon': '3rem',
};

export type AppSidebarMode = 'app' | 'platform';
