import { isNil, TemplateTelemetryEventType } from '@activepieces/shared';
import { t } from 'i18next';
import { MoreHorizontal, Settings, Shield } from 'lucide-react';
import { useState } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
import { projectCollectionUtils } from '@/features/projects';
import { templatesTelemetryApi } from '@/features/templates';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { cn } from '@/lib/utils';

import {
  ProjectNavItem,
  projectNavUtils,
  useProjectNavItems,
} from '../project-layout/project-nav';

import { ApSidebarItem } from './ap-sidebar-item';
import { sidebarStyles } from './sidebar-styles';

export function AppNav() {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  if (isNil(project)) {
    return null;
  }
  return <ProjectNav />;
}

export function AppFooterNav() {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  const isPlatformAdmin = useIsPlatformAdmin();
  const { embedState } = useEmbedding();
  return (
    <SidebarMenu className="pb-1">
      {!isNil(project) && (
        <ApSidebarItem
          type="link"
          to={`/projects/${project.id}/settings`}
          icon={Settings}
          label={t('Settings')}
        />
      )}
      {isPlatformAdmin && !embedState.isEmbedded && (
        <ApSidebarItem
          type="link"
          to="/platform/projects"
          activeOn="/platform"
          icon={Shield}
          label={t('Admin')}
        />
      )}
    </SidebarMenu>
  );
}

function ProjectNav() {
  const items = useProjectNavItems();
  const main = items.filter((item) => item.placement === 'main');
  const more = items.filter((item) => item.placement === 'more');
  return (
    <SidebarGroup>
      <SidebarMenu>
        {main.map((item) => (
          <ApSidebarItem
            key={item.id}
            type="link"
            to={item.to}
            activeOn={item.activeOn}
            icon={item.icon}
            label={item.label}
            badge={
              item.count ? <CountBadge count={item.count} /> : undefined
            }
          />
        ))}
        {more.length > 0 && <MoreMenu items={more} />}
      </SidebarMenu>
    </SidebarGroup>
  );
}

function MoreMenu({ items }: { items: ProjectNavItem[] }) {
  const { pathname } = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const { data: currentUser } = userHooks.useCurrentUser();
  const [open, setOpen] = useState(false);
  const active = items.some(
    (item) =>
      matchPath({ path: item.activeOn ?? item.to, end: false }, pathname) !==
      null,
  );
  const pending = items.reduce((sum, item) => sum + (item.count ?? 0), 0);

  const onPick = (item: ProjectNavItem) => {
    if (isMobile) setOpenMobile(false);
    if (item.id === 'templates') {
      templatesTelemetryApi.sendEvent({
        eventType: TemplateTelemetryEventType.EXPLORE_VIEW,
        userId: currentUser?.id,
      });
    }
  };

  return (
    <SidebarMenuItem>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            tooltip={t('More')}
            isActive={active && !open}
            className="data-[state=open]:bg-gray-4"
          >
            <MoreHorizontal />
            <span className={cn('min-w-0 flex-1', sidebarStyles.labelFade)}>
              {t('More')}
            </span>
            <CountBadge count={pending} />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side={isMobile ? 'bottom' : 'right'}
          align="start"
          sideOffset={8}
          className="w-56"
        >
          {items.map((item) => (
            <DropdownMenuItem key={item.id} asChild>
              <Link to={item.to} onClick={() => onPick(item)}>
                <item.icon className="size-4" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <CountBadge count={item.count} />
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

function CountBadge({ count }: { count?: number }) {
  if (isNil(count) || count <= 0) return null;
  return (
    <span className="rounded-full bg-gray-4 px-1.5 text-xs font-medium leading-5 tabular-nums text-gray-12">
      {projectNavUtils.formatCount(count)}
    </span>
  );
}
