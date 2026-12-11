import { Permission } from '@activepieces/core-utils';
import {
  AppConnectionStatus,
  ProjectType,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  LucideIcon,
  Plus,
  PlugZap,
  Settings,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { appConnectionsQueries } from '@/features/connections';
import { flowHooks } from '@/features/flows';
import { projectCollectionUtils } from '@/features/projects';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { useAuthorization } from '@/hooks/authorization-hooks';

export function useSearchCommands({
  query,
  open,
}: {
  query: string;
  open: boolean;
}): SearchCommand[] {
  const navigate = useNavigate();
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  const projectId = project?.id ?? '';
  const startFromScratch = flowHooks.useStartFromScratch(UncategorizedFolderId);
  const canReconnect = checkAccess(Permission.WRITE_APP_CONNECTION);
  const broken = appConnectionsQueries.useAppConnections({
    request: {
      projectId,
      status: [AppConnectionStatus.ERROR],
      limit: RECONNECT_LIMIT,
    },
    extraKeys: ['global-search-reconnect', projectId],
    enabled: open && canReconnect && projectId !== '',
    staleTime: 60_000,
  });
  if (!project) return [];
  const inProject = (path: string) => `/projects/${project.id}${path}`;

  const candidates: (SearchCommand & { show: boolean })[] = [
    ...(broken.data?.data ?? []).map((connection) => ({
      id: `reconnect-${connection.id}`,
      label: t('Reconnect {name}', { name: connection.displayName }),
      icon: PlugZap,
      show: canReconnect,
      run: () =>
        navigate(
          `${inProject('/connections')}?${new URLSearchParams([
            ['status', AppConnectionStatus.ERROR],
          ])}`,
        ),
    })),
    {
      id: 'new-automation',
      label: t('New automation'),
      icon: Plus,
      show: checkAccess(Permission.WRITE_FLOW),
      run: () => startFromScratch.mutate(),
    },
    {
      id: 'invite-member',
      label: t('Invite member'),
      icon: UserPlus,
      show:
        project.type === ProjectType.TEAM &&
        checkAccess(Permission.WRITE_INVITATION),
      run: () => navigate(inProject('/settings/members')),
    },
    {
      id: 'open-settings',
      label: t('Open settings'),
      icon: Settings,
      show: true,
      run: () => navigate(inProject('/settings')),
    },
  ];
  const needle = query.trim().toLowerCase();
  return candidates.flatMap(({ show, ...command }) =>
    show && (needle === '' || command.label.toLowerCase().includes(needle))
      ? [command]
      : [],
  );
}

export function useAskAssistantCommand(query: string): SearchCommand | null {
  const available = useAssistantAvailable();
  const prompt = query.trim();
  if (!available || prompt === '') return null;
  return {
    id: 'ask-assistant',
    label: t('Ask Assistant about "{prompt}"', { prompt }),
    icon: Sparkles,
    run: () => {
      useChatPanel.getState().newChat(prompt);
      useAssistantPanel.getState().setOpen(true);
    },
  };
}

function isSentence(query: string): boolean {
  const words = query.trim().split(/\s+/).filter(Boolean);
  return words.length >= SENTENCE_MIN_WORDS || query.trim().endsWith('?');
}

const RECONNECT_LIMIT = 3;
const SENTENCE_MIN_WORDS = 3;

export const searchCommandUtils = { isSentence };

export type SearchCommand = {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
};
