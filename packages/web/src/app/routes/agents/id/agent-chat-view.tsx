import { Agent } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { History, PanelLeftClose, Plus } from 'lucide-react';

import { ChatHistoryList } from '@/app/components/chat-panel/chat-history-list';
import { AIChatBox } from '@/app/routes/chat-with-ai/ai-chat-box';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AgentChatWelcome } from '@/features/agents/agent-chat-welcome';
import { cn } from '@/lib/utils';

type AgentChatViewProps = {
  agent: Agent;
  conversationsOpen: boolean;
  openedConversationId: string | undefined;
  chatSessionKey: string;
  footerNote: string;
  onSelectConversation: (conversationId: string) => void;
  onNewConversation: () => void;
  onCollapseConversations: () => void;
  onExpandConversations: () => void;
  onConversationCreated: (conversationId: string) => void;
};

export const AgentChatView = ({
  agent,
  conversationsOpen,
  openedConversationId,
  chatSessionKey,
  footerNote,
  onSelectConversation,
  onNewConversation,
  onCollapseConversations,
  onExpandConversations,
  onConversationCreated,
}: AgentChatViewProps) => {
  const queryClient = useQueryClient();

  return (
    <>
      <aside
        className={cn(
          SLIDING_ASIDE,
          'border-r',
          conversationsOpen
            ? 'w-[260px] max-sm:absolute max-sm:inset-y-0 max-sm:left-0 max-sm:z-10 max-sm:border-r-0 max-sm:bg-panel max-sm:shadow-over'
            : 'w-12',
        )}
      >
        {conversationsOpen ? (
          <div className="flex h-full w-[260px] flex-col">
            <div className="flex h-12 shrink-0 items-center gap-1 pr-2 pl-4">
              <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-gray-12">
                {t('History')}
              </h2>
              <IconButton label={t('New chat')} onClick={onNewConversation}>
                <Plus />
              </IconButton>
              <IconButton
                label={t('Hide history')}
                onClick={onCollapseConversations}
              >
                <PanelLeftClose />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1">
              <ChatHistoryList
                agentId={agent.id}
                selectedId={openedConversationId ?? null}
                onSelect={(conversationId) => {
                  onSelectConversation(conversationId);
                  if (window.matchMedia(NARROW_QUERY).matches) {
                    onCollapseConversations();
                  }
                }}
                onCurrentDeleted={onNewConversation}
              />
            </div>
          </div>
        ) : (
          <div className="flex h-full w-12 shrink-0 flex-col items-center gap-1 pt-2">
            <IconButton
              label={t('Show history')}
              onClick={onExpandConversations}
            >
              <History />
            </IconButton>
            <IconButton label={t('New chat')} onClick={onNewConversation}>
              <Plus />
            </IconButton>
          </div>
        )}
      </aside>
      <div className="flex min-h-0 min-w-0 grow flex-col">
        <AIChatBox
          key={chatSessionKey}
          incognito={false}
          agentId={agent.id}
          conversationId={openedConversationId ?? null}
          onConversationCreated={onConversationCreated}
          onTurnEnd={() =>
            void queryClient.invalidateQueries({
              queryKey: ['agents', 'one', agent.id],
            })
          }
          placeholder={t('Ask {name}...', { name: agent.displayName })}
          footerNote={footerNote}
          emptyState={
            <AgentChatWelcome
              displayName={agent.displayName}
              description={agent.description ?? null}
              icon={agent.icon}
              color={agent.color}
            />
          }
        />
      </div>
    </>
  );
};

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={onClick}
          className="text-gray-11 hover:text-gray-12"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

const NARROW_QUERY = '(max-width: 639px)';
const SLIDING_ASIDE = 'shrink-0 overflow-hidden border-gray-6';
