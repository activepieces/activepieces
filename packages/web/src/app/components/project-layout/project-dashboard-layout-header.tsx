import { isNil, Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { ComponentType, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { BoxIcon } from '@/components/icons/box';
import { ConnectIcon } from '@/components/icons/connect';
import { HistoryIcon } from '@/components/icons/history';
import { ShieldIcon } from '@/components/icons/shield';
import { VariableIcon } from '@/components/icons/variable';
import { WorkflowIcon } from '@/components/icons/workflow';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { flowApprovalsHooks } from '@/features/flow-approvals';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { ProjectHeaderActions } from './project-dashboard-page-header';

type AnimatedIconHandle = {
  startAnimation: () => void;
  stopAnimation: () => void;
};

const AnimatedTab = ({
  tab,
  isActive,
  onClick,
}: {
  tab: ProjectDashboardLayoutHeaderTab;
  isActive: boolean;
  onClick: () => void;
}) => {
  const iconRef = useRef<AnimatedIconHandle>(null);
  const IconComponent = tab.icon as React.ForwardRefExoticComponent<
    {
      className?: string;
      size?: number;
    } & React.RefAttributes<AnimatedIconHandle>
  >;

  return (
    <TabsTrigger
      value={tab.to}
      variant="outline"
      className="pb-3 whitespace-nowrap"
      onClick={onClick}
      data-state={isActive ? 'active' : 'inactive'}
      onMouseEnter={() => iconRef.current?.startAnimation()}
      onMouseLeave={() => iconRef.current?.stopAnimation()}
    >
      <IconComponent
        ref={iconRef}
        size={16}
        className="mr-2 @max-[53rem]/project-tabs:hidden"
      />
      {tab.label}
      {tab.beta && (
        <span className="ml-1.5 rounded-full bg-accent-3 px-1.5 py-0.5 text-xs font-medium leading-none text-accent-11">
          Beta
        </span>
      )}
      {!isNil(tab.badgeCount) && tab.badgeCount > 0 && (
        <span className="ml-1.5 rounded-full bg-accent-9 px-1.5 py-0.5 text-xs font-medium leading-none text-on-accent">
          {tab.badgeCount > 10 ? '10+' : tab.badgeCount}
        </span>
      )}
    </TabsTrigger>
  );
};

export const ProjectDashboardLayoutHeader = () => {
  const { project } = projectCollectionUtils.useCurrentProject();
  const { checkAccess, isFetchingProjectRole } = useAuthorization();
  const { platform } = platformHooks.useCurrentPlatform();
  const { embedState } = useEmbedding();
  const location = useLocation();
  const navigate = useNavigate();
  const isEmbedded = embedState.isEmbedded;
  const { data: pendingApprovalsBadge } =
    flowApprovalsHooks.usePendingApprovalsBadge();
  const pendingCount = pendingApprovalsBadge?.data.length ?? 0;

  const primaryTabs: ProjectDashboardLayoutHeaderTab[] = [
    {
      to: authenticationSession.appendProjectRoutePrefix('/automations'),
      label: t('Automations'),
      icon: WorkflowIcon,
      hasPermission: checkAccess(Permission.READ_FLOW),
      show: true,
    },
  ];

  const secondaryTabs: ProjectDashboardLayoutHeaderTab[] = [
    {
      to: authenticationSession.appendProjectRoutePrefix('/runs'),
      label: t('Runs'),
      icon: HistoryIcon,
      hasPermission: checkAccess(Permission.READ_RUN),
      show: true,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/connections'),
      label: t('Connections'),
      icon: ConnectIcon,
      hasPermission: checkAccess(Permission.READ_APP_CONNECTION),
      show: true,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/variables'),
      label: t('Variables'),
      icon: VariableIcon,
      hasPermission: checkAccess(Permission.READ_VARIABLE),
      show: true,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/releases'),
      icon: BoxIcon,
      label: t('Releases'),
      hasPermission:
        project.releasesEnabled &&
        checkAccess(Permission.READ_PROJECT_RELEASE) &&
        !isEmbedded,
      show: project.releasesEnabled,
    },
    {
      to: authenticationSession.appendProjectRoutePrefix('/approvals'),
      icon: ShieldIcon,
      label: t('Pending approvals'),
      hasPermission:
        !isFetchingProjectRole &&
        checkAccess(Permission.PUBLISH_SENSITIVE_FLOW_ACCESS),
      show: !!platform.plan.environmentsEnabled && !!project.sensitive,
      badgeCount: pendingCount,
    },
  ];

  const visiblePrimaryTabs = primaryTabs.filter(
    (tab) => tab.show && tab.hasPermission,
  );
  const visibleSecondaryTabs = secondaryTabs.filter(
    (tab) => tab.show && tab.hasPermission,
  );

  return (
    <div className="flex flex-col">
      {!embedState.hideSideNav && (
        <Tabs className="@container/project-tabs flex items-center gap-3 border-b px-3 pt-2">
          <TabsList
            ref={trackScrollFade}
            variant="outline"
            className="relative min-w-0 overflow-x-auto scrollbar-none data-[fade-end]:[mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] data-[fade-start]:[mask-image:linear-gradient(to_right,transparent,black_24px)] data-[fade-start]:data-[fade-end]:[mask-image:linear-gradient(to_right,transparent,black_24px,black_calc(100%-24px),transparent)]"
          >
            {visiblePrimaryTabs.map((tab) => (
              <AnimatedTab
                key={tab.to}
                tab={tab}
                isActive={location.pathname.includes(tab.to)}
                onClick={() => navigate(tab.to)}
              />
            ))}
            {visiblePrimaryTabs.length > 0 &&
              visibleSecondaryTabs.length > 0 && (
                <Separator
                  orientation="vertical"
                  className="mx-2 h-5 self-center mb-2"
                />
              )}
            {visibleSecondaryTabs.map((tab) => (
              <AnimatedTab
                key={tab.to}
                tab={tab}
                isActive={location.pathname.includes(tab.to)}
                onClick={() => navigate(tab.to)}
              />
            ))}
          </TabsList>
          {!isEmbedded && <ProjectHeaderActions />}
        </Tabs>
      )}
    </div>
  );
};

ProjectDashboardLayoutHeader.displayName = 'ProjectDashboardLayoutHeader';

type ProjectDashboardLayoutHeaderTab = {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string; size?: number }>;
  hasPermission: boolean;
  show: boolean;
  beta?: boolean;
  badgeCount?: number;
};

function trackScrollFade(list: HTMLElement | null) {
  if (!list) return;
  const update = () => {
    list.toggleAttribute('data-fade-start', list.scrollLeft > 0);
    list.toggleAttribute(
      'data-fade-end',
      list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
    );
  };
  const active = list.querySelector<HTMLElement>('[data-state=active]');
  if (active) {
    list.scrollLeft = Math.max(
      0,
      active.offsetLeft + active.offsetWidth - list.clientWidth,
    );
  }
  update();
  const observer = new ResizeObserver(update);
  observer.observe(list);
  list.addEventListener('scroll', update, { passive: true });
  return () => {
    observer.disconnect();
    list.removeEventListener('scroll', update);
  };
}
