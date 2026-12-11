import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { ArrowLeft, History, PanelRightClose, Plus } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ChatHistoryList } from '@/app/components/chat-panel/chat-history-list';
import {
  ChatSwitcher,
  ChatSwitcherOpener,
} from '@/app/components/chat-panel/chat-switcher';
import { AIChatBox } from '@/app/routes/chat-with-ai/ai-chat-box';
import { ChatAppLinks } from '@/app/routes/chat-with-ai/components/chat-app-links';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { assistantClientActions } from '@/features/assistant/assistant-client-actions';
import {
  AssistantComposerSlots,
  AssistantComposerSlotsProvider,
} from '@/features/assistant/assistant-composer-slots';
import { assistantContextUtils } from '@/features/assistant/assistant-context';
import { AssistantContextChip } from '@/features/assistant/assistant-context-chip';
import { AssistantHighlightLayer } from '@/features/assistant/assistant-highlight';
import { AssistantMentionPicker } from '@/features/assistant/assistant-mention-picker';
import { AssistantModeMenu } from '@/features/assistant/assistant-mode-menu';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { AssistantSuggestions } from '@/features/assistant/assistant-suggestions';
import { chatConversations } from '@/features/chat/lib/chat-conversations';
import { chatQueryKeys } from '@/features/chat/lib/chat-query-keys';
import { useOpenSetting } from '@/features/settings-nav';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

import { AssistantTaskChip } from './assistant-task-chip';

export function AssistantPanelView() {
  const conversationId = useChatPanel((s) => s.conversationId);
  const newChatToken = useChatPanel((s) => s.newChatToken);
  const pendingPrompt = useChatPanel((s) => s.pendingPrompt);
  const pendingFiles = useChatPanel((s) => s.pendingFiles);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [switcher, setSwitcher] = useState<SwitcherState>(SWITCHER_CLOSED);
  const [typingId, setTypingId] = useState<string | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const openSetting = useOpenSetting();
  const openSettingRef = useRef(openSetting);
  openSettingRef.current = openSetting;
  useEffect(
    () =>
      assistantClientActions.registerSettingOpener((id) =>
        openSettingRef.current(id),
      ),
    [],
  );
  useEffect(
    () =>
      assistantClientActions.bind({
        navigate: (to) => navigate(to),
        refreshData: () => queryClient.invalidateQueries(),
      }),
    [navigate, queryClient],
  );
  useEffect(() => {
    useChatPanel.getState().setPanelMounted(true);
    return () => useChatPanel.getState().setPanelMounted(false);
  }, []);

  const openConversation = (id: string) => {
    setHistoryOpen(false);
    useChatPanel.getState().showConversation(id);
  };
  const startFresh = () => {
    setHistoryOpen(false);
    setSwitcher(SWITCHER_CLOSED);
    useChatPanel.getState().newChat();
  };

  return (
    <section
      aria-label={t('Assistant')}
      data-assistant-panel=""
      className="@container/chat flex h-full min-h-0 flex-col bg-panel"
    >
      <AssistantHighlightLayer />
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-gray-6 pr-3 pl-2">
        {historyOpen ? (
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <HeaderButton
              label={t('Back to chat')}
              onClick={() => setHistoryOpen(false)}
            >
              <ArrowLeft />
            </HeaderButton>
            <h2 className="truncate text-sm font-medium text-gray-12">
              {t('History')}
            </h2>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-1">
            <ChatSwitcher
              conversationId={conversationId}
              layout="dock"
              typing={typingId !== null && typingId === conversationId}
              open={switcher.open}
              openedBy={switcher.openedBy}
              onOpenChange={setSwitcher}
              onSelect={openConversation}
              onShowAll={() => setHistoryOpen(true)}
              onTitleEdited={() => setTypingId(null)}
            />
          </div>
        )}
        <AssistantTaskChip />
        <div className="flex shrink-0 items-center gap-0.5">
          <HeaderButton
            label={t('History')}
            aria-pressed={historyOpen}
            onClick={() => setHistoryOpen((open) => !open)}
          >
            <History />
          </HeaderButton>
          <HeaderButton label={t('New chat')} onClick={startFresh}>
            <Plus />
          </HeaderButton>
          <HeaderButton
            label={t('Hide Assistant')}
            onClick={() => useAssistantPanel.getState().setOpen(false)}
          >
            <PanelRightClose />
          </HeaderButton>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        {historyOpen && (
          <div className="absolute inset-0 z-10 bg-panel">
            <ChatHistoryList
              selectedId={conversationId}
              onSelect={openConversation}
              onCurrentDeleted={startFresh}
            />
          </div>
        )}
        <div inert={historyOpen} className="flex h-full flex-col">
          <AssistantBody
            conversationId={conversationId}
            newChatToken={newChatToken}
            prompt={pendingPrompt}
            files={pendingFiles}
            onTitleTyped={setTypingId}
          />
        </div>
      </div>
    </section>
  );
}

const AssistantBody = memo(function AssistantBody({
  conversationId,
  newChatToken,
  prompt,
  files,
  onTitleTyped,
}: {
  conversationId: string | null;
  newChatToken: number;
  prompt?: string;
  files?: File[];
  onTitleTyped: (conversationId: string) => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient
      .invalidateQueries({ queryKey: chatQueryKeys.allConversationLists() })
      .catch(() => undefined);
  return (
    <AssistantComposerSlotsProvider slots={SLOTS}>
      <ChatAppLinks>
        <AIChatBox
          key={newChatToken}
          incognito={false}
          compact
          autoFocusComposer={newChatToken > 0}
          conversationId={conversationId}
          initialPrompt={prompt}
          initialFiles={files}
          placeholder={t('Ask or tell the Assistant to do something')}
          emptyState={<AssistantSuggestions />}
          onConversationCreated={(id) => {
            useChatPanel.getState().conversationCreated(id);
            invalidate();
          }}
          onConversationMissing={() =>
            useChatPanel.getState().conversationMissing()
          }
          onTitleUpdate={(next) => {
            const id = useChatPanel.getState().conversationId;
            if (id) {
              chatConversations.setTitle({ queryClient, id, title: next });
              onTitleTyped(id);
            }
            invalidate();
          }}
        />
      </ChatAppLinks>
    </AssistantComposerSlotsProvider>
  );
});

function HeaderButton({
  label,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip delayDuration={TOOLTIP_DELAY_MS}>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          className="text-gray-11 hover:text-gray-12 aria-pressed:bg-gray-4 aria-pressed:text-gray-12"
          {...props}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

const SLOTS: AssistantComposerSlots = {
  chip: <AssistantContextChip key="assistant-context" />,
  toolbar: (composer) => <AssistantMentionPicker composer={composer} />,
  toolbarEnd: <AssistantModeMenu />,
  transformOutgoing: assistantContextUtils.encodeMentions,
};

const TOOLTIP_DELAY_MS = 500;
const SWITCHER_CLOSED: SwitcherState = { open: false, openedBy: 'pointer' };

type SwitcherState = { open: boolean; openedBy: ChatSwitcherOpener };
