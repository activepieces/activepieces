import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { AtSign } from 'lucide-react';
import { useState } from 'react';

import { PromptInputAction } from '@/components/prompt-kit/prompt-input';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover';
import { chatApi } from '@/features/chat/lib/chat-api';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { appConnectionsApi } from '@/features/connections/api/app-connections';
import { flowRunsApi } from '@/features/flow-runs/api/flow-runs-api';
import { flowsApi } from '@/features/flows/api/flows-api';
import { foldersApi } from '@/features/folders/api/folders-api';
import { projectMembersApi } from '@/features/members/api/project-members-api';
import { tablesApi } from '@/features/tables/api/tables-api';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { ComposerAccess } from './assistant-composer-slots';
import {
  AssistantMention,
  AssistantMentionKind,
  assistantContextUtils,
} from './assistant-context';

export function AssistantMentionPicker({
  composer,
}: {
  composer: ComposerAccess;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<AssistantMentionKind | 'all'>('all');
  const [lastValue, setLastValue] = useState(composer.value);
  if (composer.value !== lastValue) {
    setLastValue(composer.value);
    if (composer.value.endsWith('@') && !lastValue.endsWith('@')) {
      setOpen(true);
    }
  }
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['assistant-mentions', authenticationSession.getProjectId()],
    queryFn: loadMentions,
    enabled: open,
    staleTime: STALE_MS,
  });
  const shown =
    kind === 'all' ? items : items.filter((item) => item.kind === kind);
  const pick = (mention: AssistantMention) => {
    assistantContextUtils.addMention(mention);
    const base = composer.value.endsWith('@')
      ? composer.value.slice(0, -1)
      : composer.value;
    const spacer = base.length === 0 || base.endsWith(' ') ? '' : ' ';
    composer.fill(`${base}${spacer}@${mention.label} `);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <span className="flex">
          <PromptInputAction tooltip={t('Mention something')}>
            <button
              type="button"
              aria-label={t('Mention something')}
              onClick={() => setOpen((value) => !value)}
              className={cn(
                'flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 sm:size-8',
                focusRing,
              )}
            >
              <AtSign className="size-4" />
            </button>
          </PromptInputAction>
        </span>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        collisionPadding={12}
        className="w-80 p-0"
      >
        <Command>
          <CommandInput placeholder={t('Search automations, people, runs…')} />
          <div className="flex flex-wrap gap-1 border-b border-gray-5 p-2">
            {kindTabs().map((tab) => (
              <button
                key={tab.kind}
                type="button"
                aria-pressed={kind === tab.kind}
                onClick={() => setKind(tab.kind)}
                className={cn(
                  'h-6 rounded-md px-2 text-xs text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 aria-pressed:bg-gray-4 aria-pressed:text-gray-12',
                  focusRing,
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <CommandList className="max-h-72">
            <CommandEmpty>
              {isLoading ? t('Loading…') : t('Nothing matches')}
            </CommandEmpty>
            {kindTabs()
              .filter((tab) => tab.kind !== 'all')
              .map((tab) => {
                const group = shown.filter((item) => item.kind === tab.kind);
                if (group.length === 0) return null;
                return (
                  <CommandGroup key={tab.kind} heading={tab.label}>
                    {group.map((item) => (
                      <CommandItem
                        key={`${item.kind}-${item.id}`}
                        value={`${item.label} ${item.kind} ${item.id}`}
                        onSelect={() => pick(item)}
                      >
                        <span className="truncate">{item.label}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                );
              })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

async function loadMentions(): Promise<AssistantMention[]> {
  const projectId = authenticationSession.getProjectId();
  if (!projectId) return [];
  const settled = await Promise.all<AssistantMention[]>([
    flowsApi
      .list({ projectId, limit: LIMIT, cursor: undefined })
      .then((page) =>
        page.data.map((flow) =>
          entry({ kind: 'flow', id: flow.id, label: flow.version.displayName }),
        ),
      )
      .catch(() => []),
    tablesApi
      .list({ projectId, limit: LIMIT })
      .then((page) =>
        page.data.map((table) =>
          entry({ kind: 'table', id: table.id, label: table.name }),
        ),
      )
      .catch(() => []),
    flowRunsApi
      .list({ projectId, limit: RUN_LIMIT })
      .then((page) =>
        page.data.map((run) =>
          entry({
            kind: 'run',
            id: run.id,
            label: t('Run of {flow}', {
              flow: run.flowVersion?.displayName ?? '',
            }),
          }),
        ),
      )
      .catch(() => []),
    appConnectionsApi
      .list({ projectId, limit: LIMIT })
      .then((page) =>
        page.data.map((connection) =>
          entry({
            kind: 'connection',
            id: connection.id,
            label: connection.displayName,
          }),
        ),
      )
      .catch(() => []),
    projectMembersApi
      .list({ projectId, limit: LIMIT })
      .then((page) =>
        page.data.map((member) =>
          entry({
            kind: 'person',
            id: member.userId,
            label:
              [member.user.firstName, member.user.lastName]
                .filter(Boolean)
                .join(' ') || member.user.email,
          }),
        ),
      )
      .catch(() => []),
    foldersApi
      .list()
      .then((folders) =>
        folders.map((folder) =>
          entry({ kind: 'folder', id: folder.id, label: folder.displayName }),
        ),
      )
      .catch(() => []),
    chatApi
      .listConversations({ limit: RUN_LIMIT })
      .then((page) =>
        page.data.map((chat) =>
          entry({
            kind: 'chat',
            id: chat.id,
            label: chat.title ?? t('Untitled chat'),
          }),
        ),
      )
      .catch(() => []),
  ]);
  return [...settled.flat(), ...settingMentions()];
}

function entry(mention: AssistantMention): AssistantMention {
  return mention;
}

function settingMentions(): AssistantMention[] {
  return [
    entry({
      kind: 'setting',
      id: 'space-general',
      label: t('Space name and approvals'),
    }),
    entry({ kind: 'setting', id: 'space-members', label: t('Members') }),
    entry({ kind: 'setting', id: 'space-alerts', label: t('Alerts') }),
    entry({ kind: 'setting', id: 'you-appearance', label: t('Appearance') }),
    entry({
      kind: 'setting',
      id: 'you-assistant',
      label: t('Assistant instructions and memory'),
    }),
  ];
}

function kindTabs(): { kind: AssistantMentionKind | 'all'; label: string }[] {
  return [
    { kind: 'all', label: t('All') },
    { kind: 'flow', label: t('Automations') },
    { kind: 'table', label: t('Tables') },
    { kind: 'run', label: t('Runs') },
    { kind: 'connection', label: t('Connections') },
    { kind: 'person', label: t('People') },
    { kind: 'folder', label: t('Folders') },
    { kind: 'setting', label: t('Settings') },
    { kind: 'chat', label: t('Chats') },
  ];
}

const LIMIT = 50;
const RUN_LIMIT = 10;
const STALE_MS = 30_000;
