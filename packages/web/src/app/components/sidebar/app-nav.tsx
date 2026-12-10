import {
  isNil,
  ProjectWithLimits,
  TemplateTelemetryEventType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { LayoutTemplate, Settings, Shield } from 'lucide-react';

import { ChatSparkIcon } from '@/components/icons/chat-spark';
import { useEmbedding } from '@/components/providers/embed-provider';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarSeparator,
} from '@/components/ui/sidebar-shadcn';
import { projectCollectionUtils } from '@/features/projects';
import { templatesTelemetryApi } from '@/features/templates';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import { userHooks } from '@/hooks/user-hooks';

import {
  projectNavUtils,
  useProjectNavItems,
} from '../project-layout/project-nav';

import { ApSidebarItem } from './ap-sidebar-item';
import { ProjectSwitcher } from './project-switcher';

export function AppNav() {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  return (
    <>
      <ChatGroup />
      {!isNil(project) && <ProjectGroup project={project} />}
      <SidebarSeparator className="mx-4" />
      <SidebarGroup>
        <SidebarMenu>
          <TemplatesItem />
        </SidebarMenu>
      </SidebarGroup>
    </>
  );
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

function ChatGroup() {
  const showChat = useChatOn();
  const chatRoute = chatPanelUtils.useChatRoute();
  if (!showChat) {
    return null;
  }
  return (
    <SidebarGroup className="pb-0">
      <SidebarMenu>
        <ApSidebarItem
          type="link"
          to={chatRoute}
          icon={ChatSparkIcon}
          label={t('Chat')}
        />
      </SidebarMenu>
    </SidebarGroup>
  );
}

function ProjectGroup({ project }: { project: ProjectWithLimits }) {
  const items = useProjectNavItems();
  return (
    <SidebarGroup className="gap-1">
      <ProjectSwitcher project={project} />
      <SidebarMenu>
        {items.map((item) => (
          <ApSidebarItem
            key={item.id}
            type="link"
            to={item.to}
            activeOn={item.activeOn}
            icon={item.icon}
            label={item.label}
            badge={
              !isNil(item.count) && item.count > 0 ? (
                <span className="rounded-full bg-gray-4 px-1.5 text-xs font-medium leading-5 tabular-nums text-gray-12">
                  {projectNavUtils.formatCount(item.count)}
                </span>
              ) : undefined
            }
          />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}

function TemplatesItem() {
  const { data: currentUser } = userHooks.useCurrentUser();
  return (
    <ApSidebarItem
      type="link"
      to="/templates"
      icon={LayoutTemplate}
      label={t('Templates')}
      onClick={() =>
        templatesTelemetryApi.sendEvent({
          eventType: TemplateTelemetryEventType.EXPLORE_VIEW,
          userId: currentUser?.id,
        })
      }
    />
  );
}
