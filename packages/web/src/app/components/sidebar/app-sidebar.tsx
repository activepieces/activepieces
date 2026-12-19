import { ApEdition, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowLeft,
  ChevronsUpDown,
  PanelLeft,
  PanelLeftClose,
  Search,
} from 'lucide-react';
import React, { ComponentType } from 'react';
import { Link } from 'react-router-dom';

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
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { SidebarUsageLimits } from '@/features/billing';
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
      style={isPlatform ? SETTINGS_SIDEBAR_STYLE : SIDEBAR_STYLE}
    >
      <TooltipProvider delayDuration={300}>
        <MobileSidebarBar />
        <Sidebar collapsible="icon" className="border-r-0">
          {mode === 'app' ? <AppHeader /> : <PlatformHeader />}
          <SidebarContent
            className={cn(
              sidebarStyles.scrollArea,
              'group-data-[collapsible=icon]:overflow-y-auto',
              isPlatform && [sidebarStyles.fadeBottom, 'pt-0']
            )}
          >
            {mode === 'app' ? <AppNav /> : <PlatformNav />}
          </SidebarContent>
          <SidebarFooter
            className={cn(
              'gap-1 overflow-hidden',
              isPlatform && 'gap-2 border-t border-gray-5 pt-2'
            )}
          >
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
  const { setOpen: setSearchOpen } = useGlobalSearch();
  const { embedState } = useEmbedding();
  const { state, isMobile, toggleSidebar, setOpenMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const closeMobileSheet = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };
  const openSearch = () => {
    closeMobileSheet();
    setSearchOpen(true);
  };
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
        tooltip={t('Open sidebar')}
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
          <HeaderActions>
            <HeaderIconButton
              label={t('Search')}
              icon={Search}
              onClick={openSearch}
            />
            <HeaderIconButton
              label={t('Close sidebar')}
              icon={PanelLeftClose}
              onClick={toggleSidebar}
            />
          </HeaderActions>
        </SidebarMenuItem>
      </SidebarMenu>
      <CollapsedOnlyRow>
        <SidebarMenuButton
          tooltip={t('Search')}
          aria-label={t('Search')}
          className="text-gray-11"
          onClick={(event) => {
            event.stopPropagation();
            openSearch();
          }}
        >
          <Search />
        </SidebarMenuButton>
      </CollapsedOnlyRow>
    </SidebarHeader>
  );
}

function PlatformHeader() {
  const chatOn = useChatEnabled();
  const { checkAccess } = useAuthorization();
  const { toggleSidebar, state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === 'collapsed' && !isMobile;
  const branding = flagsHooks.useWebsiteBranding();
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { setOpen: setSearchOpen } = useGlobalSearch();
  const defaultRoute = determineDefaultRoute({
    checkAccess,
    chatEnabled: chatOn,
  });
  const openSearch = () => {
    if (isMobile) setOpenMobile(false);
    setSearchOpen(true);
  };

  const switcher = (
    <button
      type="button"
      className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg pr-1.5 pl-2 text-left text-sm font-semibold text-gray-12 outline-none hover:bg-gray-3 focus-visible:ring-2 focus-visible:ring-accent-9/30"
    >
      <img
        src={branding.logos.logoIconUrl}
        alt=""
        className="size-5 max-w-none shrink-0 rounded-[5px]"
        draggable={false}
      />
      <span className="min-w-0 flex-1 truncate">
        {platform?.name ?? branding.websiteName}
      </span>
      <ChevronsUpDown className="size-3.5 shrink-0 text-gray-9" />
    </button>
  );

  return (
    <SidebarHeader className="gap-0 p-0">
      <div className="flex h-13 items-center gap-0.5 px-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={collapsed ? t('Open sidebar') : t('Close sidebar')}
              aria-expanded={!collapsed}
              onClick={toggleSidebar}
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-gray-11 outline-none hover:bg-gray-3 hover:text-gray-12 focus-visible:ring-2 focus-visible:ring-accent-9/30"
            >
              <PanelLeft className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {collapsed ? t('Open sidebar') : t('Close sidebar')}
          </TooltipContent>
        </Tooltip>
        {!collapsed &&
          (edition === ApEdition.CLOUD ? (
            <PlatformSwitcher>{switcher}</PlatformSwitcher>
          ) : (
            switcher
          ))}
      </div>
      <SidebarMenu className="px-2">
        <SidebarMenuItem>
          {collapsed ? (
            <SidebarMenuButton
              tooltip={t('Search')}
              aria-label={t('Search')}
              className="text-gray-11"
              onClick={openSearch}
            >
              <Search />
            </SidebarMenuButton>
          ) : (
            <button
              type="button"
              onClick={openSearch}
              className="flex h-8 w-full items-center gap-2 rounded-lg border border-gray-6 bg-panel pr-1.5 pl-2 text-sm text-gray-9 outline-none hover:border-gray-7 focus-visible:ring-2 focus-visible:ring-accent-9/30"
            >
              <Search className="size-4 shrink-0" />
              <span className="flex-1 text-left">{t('Search')}</span>
              <kbd className="flex h-5 items-center rounded-[5px] border border-gray-6 px-1 font-sans text-[11px] leading-none text-gray-9">
                ⌘K
              </kbd>
            </button>
          )}
        </SidebarMenuItem>
        <SidebarMenuItem className="pt-2">
          <SidebarMenuButton
            asChild
            tooltip={t('Back to app')}
            className="h-8 gap-2 rounded-lg px-2 text-gray-11 hover:bg-gray-3 hover:text-gray-12"
          >
            <Link to={defaultRoute}>
              <ArrowLeft className="size-4" />
              <span className={sidebarStyles.labelFade}>
                {t('Back to app')}
              </span>
            </Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>
  );
}

function HeaderActions({ children }: { children: React.ReactNode }) {
  const { state, isMobile } = useSidebar();

  return (
    <div
      inert={state === 'collapsed' && !isMobile}
      className="absolute top-0 left-[calc(var(--sidebar-width)-1rem-4.125rem)] flex w-[4.125rem] items-center justify-end gap-0.5 transition-opacity duration-(--dur-fast) ease-(--ease-ap-out) group-data-[collapsible=icon]:opacity-0 motion-reduce:transition-none"
    >
      {children}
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
          '[@media(max-height:600px)]:hidden'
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
  const { state, isMobile } = useSidebar();

  return (
    <div
      inert={state === 'collapsed' && !isMobile}
      className={cn(
        sidebarStyles.hideWhenCollapsed,
        '[@media(max-height:600px)]:hidden'
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="w-[calc(var(--sidebar-width)-1rem)]">
          <SidebarUsageLimits />
        </div>
      </div>
    </div>
  );
}

function HeaderIconButton({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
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
      <TooltipContent side="right">{label}</TooltipContent>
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

const SETTINGS_SIDEBAR_STYLE: typeof SIDEBAR_STYLE = {
  '--sidebar-width': '15rem',
  '--sidebar-width-icon': '3rem',
};

export type AppSidebarMode = 'app' | 'platform';
