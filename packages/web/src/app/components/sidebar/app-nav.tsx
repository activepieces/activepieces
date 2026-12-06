import { t } from 'i18next';
import { Bot, Layers, Shield, Table2, Unplug, Workflow } from 'lucide-react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { ChatSparkIcon } from '@/components/icons/chat-spark';
import { useEmbedding } from '@/components/providers/embed-provider';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarSeparator,
} from '@/components/ui/sidebar-shadcn';
import { useAgentsNavVisible } from '@/features/agents';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { useIsPlatformAdmin } from '@/hooks/authorization-hooks';
import {
  ALL_AUTOMATIONS_PATH,
  ALL_TABLES_PATH,
  WORKSPACE_PATH,
} from '@/lib/all-items-paths';

import { MCP_CLIENT_BRANDING } from '../../routes/mcp-server/mcp-client-display';
import { mcpHooks } from '../project-settings/mcp-server/utils/mcp-hooks';

import { ApSidebarItem } from './ap-sidebar-item';

export function AppNav() {
  const showAgents = useAgentsNavVisible();

  return (
    <>
      <DriversGroup />
      <SidebarGroup>
        <SidebarMenu>
          {showAgents && (
            <ApSidebarItem
              type="link"
              to="/agents"
              icon={Bot}
              label={t('Agents')}
            />
          )}
          <ApSidebarItem
            type="link"
            to={ALL_AUTOMATIONS_PATH}
            icon={Workflow}
            label={t('Automations')}
          />
          <ApSidebarItem
            type="link"
            to={ALL_TABLES_PATH}
            icon={Table2}
            label={t('Tables')}
          />
        </SidebarMenu>
      </SidebarGroup>
      <SidebarSeparator className="mx-4 my-1" />
      <SidebarGroup>
        <SidebarMenu>
          <ApSidebarItem
            type="link"
            to={WORKSPACE_PATH}
            icon={Layers}
            label={t('Workspace')}
          />
        </SidebarMenu>
      </SidebarGroup>
    </>
  );
}

function DriversGroup() {
  const { reachesMcp } = mcpHooks.useMcpReach({ enabled: true });
  const showChat = useChatOn();
  const chatRoute = chatPanelUtils.useChatRoute();

  if (!showChat && !reachesMcp) {
    return null;
  }

  return (
    <>
      <SidebarGroup className="pb-1">
        <SidebarMenu>
          {showChat && (
            <ApSidebarItem
              type="link"
              to={chatRoute}
              icon={ChatSparkIcon}
              label={t('Chat & Explore')}
            />
          )}
          {reachesMcp && (
            <ApSidebarItem
              type="link"
              to="/mcp-server"
              icon={Unplug}
              label={t('MCP')}
              badge={<McpClientLogos />}
            />
          )}
        </SidebarMenu>
      </SidebarGroup>
      <SidebarSeparator className="mx-4 my-1" />
    </>
  );
}

export function PlatformAdminNavItem() {
  const showPlatformAdmin = useIsPlatformAdmin();
  const { embedState } = useEmbedding();

  if (embedState.isEmbedded || !showPlatformAdmin) {
    return null;
  }

  return (
    <>
      <SidebarSeparator className="mx-2 my-1" />
      <SidebarMenu className="pb-1">
        <ApSidebarItem
          type="link"
          to="/platform/projects"
          activeOn="/platform"
          icon={Shield}
          label={t('Platform Admin')}
        />
      </SidebarMenu>
    </>
  );
}

function McpClientLogos() {
  return (
    <span aria-hidden className="ml-auto flex shrink-0 items-center gap-0.5">
      {MCP_SIDEBAR_CLIENTS.map((client) => (
        <LogoPlate
          key={client}
          size="xxs"
          src={MCP_CLIENT_BRANDING[client].icon}
          alt=""
          className="size-4.5 rounded-md border border-gray-6"
          innerClassName="p-px"
        />
      ))}
    </span>
  );
}

const MCP_SIDEBAR_CLIENTS = ['claude', 'chatgpt', 'cursor'] as const;
