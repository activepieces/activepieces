import { isNil } from '@activepieces/core-utils';

import { projectCollectionUtils } from '@/features/projects';
import { useShellHandle } from '@/lib/shell-handle';

import { platformMcpHooks } from '../../platform/setup/mcp/platform-mcp-hooks';

const READ_TOOL = 'ap_platform_read';
const WRITE_TOOL = 'ap_platform_write';

export function useReadOnlyAdminChat(): AdminChatLimit | null {
  const onAdminPage = useShellHandle().shell === 'platform';
  const { data: projects } = projectCollectionUtils.useAll();
  const noProject = projects.length === 0;
  const { data: server } = platformMcpHooks.usePlatformMcpServer({
    enabled: onAdminPage && noProject,
  });
  if (!onAdminPage || !noProject || isNil(server)) return null;
  const disabled = server.disabledTools ?? [];
  const readsOff = disabled.includes(READ_TOOL);
  const writesOff = disabled.includes(WRITE_TOOL);
  if (readsOff && writesOff) return 'nothing';
  if (writesOff) return 'read-only';
  return readsOff ? 'no-reads' : null;
}

export type AdminChatLimit = 'read-only' | 'no-reads' | 'nothing';
