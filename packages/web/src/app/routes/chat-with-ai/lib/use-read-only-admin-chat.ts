import { isNil } from '@activepieces/core-utils';

import { PLATFORM_TOOLS } from '@/features/chat/lib/platform-api-pages';
import { projectCollectionUtils } from '@/features/projects';
import { useShellHandle } from '@/lib/shell-handle';

import { platformMcpHooks } from '../../platform/setup/mcp/platform-mcp-hooks';

export function useReadOnlyAdminChat(): AdminChatLimit | null {
  const onAdminPage = useShellHandle().shell === 'platform';
  const { data: projects } = projectCollectionUtils.useAll();
  const { data: server } = platformMcpHooks.usePlatformMcpServer({
    enabled: onAdminPage,
  });
  if (!onAdminPage || isNil(server)) return null;
  const disabled = server.disabledTools ?? [];
  const readsOff = disabled.includes(PLATFORM_TOOLS.read);
  const writesOff =
    projects.length === 0 && disabled.includes(PLATFORM_TOOLS.write);
  if (readsOff && writesOff) return 'nothing';
  if (writesOff) return 'read-only';
  return readsOff ? 'no-reads' : null;
}

export type AdminChatLimit = 'read-only' | 'no-reads' | 'nothing';
