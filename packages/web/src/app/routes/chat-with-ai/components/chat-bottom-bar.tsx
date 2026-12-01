import { isNil } from '@activepieces/core-utils';
import { AgentPageContext } from '@activepieces/shared';
import { t } from 'i18next';
import { CircleSlash, Info } from 'lucide-react';
import { ReactNode, useEffect, useRef, useState } from 'react';

import {
  NoteStrip,
  NoteStripButton,
} from '@/features/chat/components/note-strip';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { chatStoreSelectors } from '@/features/chat/lib/chat-store';
import { useChatStoreContext } from '@/features/chat/lib/chat-store-context';
import { MultiQuestion } from '@/features/chat/lib/chat-store-types';
import {
  AnyToolPart,
  ChatUIMessage,
  chatPartUtils,
} from '@/features/chat/lib/chat-types';
import { followHold } from '@/features/chat/lib/follow/follow-hold';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';

import {
  isConnectionPickerData,
  ProjectPickerData,
} from '../lib/message-parsers';
import { skippedLabelOf } from '../lib/skipped-label';

import { ActionPreviewCard } from './action-preview-card';
import { ChatCardSkeleton } from './chat-card-primitives';
import { ChatInput, ComposerHandle, ComposerNote } from './chat-input';
import { ConnectionPickerCard } from './connection-picker-card';
import { FollowFinishedNote } from './follow-finished-note';
import { FollowOfferRow } from './follow-offer-row';
import { McpReconnectCard, McpReconnectData } from './mcp-reconnect-card';
import { MultiQuestionForm } from './multi-question-form';
import { ProjectPickerCard } from './project-picker-card';

export function ChatBottomBar({
  isStreaming,
  onSend,
  onStop,
  onInputChange,
  modelPicker,
  sendBlockedReason,
  blockedNote,
  lastAssistantMessage,
  lastMessageId,
  placeholder,
  banner,
  recede,
  composerRef,
  chatSession,
  autoFocus,
  replyStopped,
}: ChatBottomBarProps) {
  const [composerEngaged, setComposerEngaged] = useState(false);
  const [skipped, setSkipped] = useState<{ label: string; at: number } | null>(
    null,
  );
  const showSkipped = (label: string) => {
    const at = performance.now();
    setSkipped({ label, at });
    setTimeout(
      () => setSkipped((current) => (current?.at === at ? null : current)),
      SKIPPED_VISIBLE_MS,
    );
  };
  const sendBlocked = !isNil(sendBlockedReason);
  const pendingActionPreview = useChatStoreContext((s) =>
    chatStoreSelectors.pendingActionPreview({
      state: s,
      lastAssistantMessage,
    }),
  );
  const activeDisplayTool = useChatStoreContext((s) =>
    chatStoreSelectors.activeDisplayTool({
      state: s,
      lastAssistantMessage,
    }),
  );
  const activeQuestions = useChatStoreContext((s) =>
    chatStoreSelectors.activeQuestions({ state: s, lastAssistantMessage }),
  );
  const hasActiveForm = useChatStoreContext((s) =>
    chatStoreSelectors.hasActiveForm({ state: s, lastAssistantMessage }),
  );

  const approveGate = useChatStoreContext((s) => s.approveGate);
  const rejectGate = useChatStoreContext((s) => s.rejectGate);
  const dismissForm = useChatStoreContext((s) => s.dismissForm);

  let activeCard: ReactNode = null;
  let skip: { label: string; run: () => void; blocked: boolean } | null = null;
  let showAskStrip = false;

  if (pendingActionPreview) {
    const toolCallId = pendingActionPreview.toolCallId;
    skip = {
      label: t('Skipped running {name}', {
        name: pendingActionPreview.actionDisplayName,
      }),
      run: () => rejectGate(toolCallId),
      blocked: false,
    };
    activeCard = (
      <ActionPreviewCard
        key={toolCallId}
        preview={pendingActionPreview}
        onRun={() => approveGate(toolCallId)}
        onCancel={() => rejectGate(toolCallId)}
        onDismiss={() => skipCard(skip)}
      />
    );
  } else if (activeDisplayTool) {
    const toolCallId = chatPartUtils.getToolCallId(activeDisplayTool);
    skip = {
      label: skippedLabelOf(activeDisplayTool),
      run: () => rejectGate(toolCallId),
      blocked: false,
    };
    showAskStrip =
      rendersCard(activeDisplayTool) &&
      !(
        chatPartUtils.getToolPartName(activeDisplayTool) ===
          'ap_show_questions' && activeQuestions.length === 0
      );
    activeCard = (
      <BlockingDisplayCard
        toolPart={activeDisplayTool}
        toolCallId={toolCallId}
        activeQuestions={activeQuestions}
        onResolve={(payload) => approveGate(toolCallId, payload)}
        onSkip={() => skipCard(skip)}
      />
    );
  } else if (hasActiveForm && !isStreaming) {
    skip = {
      label: t('Skipped the questions'),
      run: () => {
        if (lastMessageId) dismissForm(lastMessageId);
        void onSend(t('Skip these questions'));
      },
      blocked: sendBlocked,
    };
    showAskStrip = true;
    activeCard = (
      <MultiQuestionForm
        key={lastMessageId}
        questions={activeQuestions}
        blockedReason={sendBlockedReason}
        onSubmit={(text) => {
          if (lastMessageId) dismissForm(lastMessageId);
          void onSend(text);
        }}
        onDismiss={() => skipCard(skip)}
      />
    );
  }

  function skipCard(current: typeof skip) {
    if (isNil(current) || current.blocked) return;
    current.run();
    showSkipped(current.label);
    rootRef.current?.querySelector('textarea')?.focus();
  }

  const handleSend = (
    text: string,
    files?: File[],
    options?: { pageContext?: AgentPageContext | null },
  ) => {
    void onSend(text, files, options);
    if (skip && !skip.blocked) {
      if (activeDisplayTool || pendingActionPreview) skip.run();
      else if (lastMessageId) dismissForm(lastMessageId);
      showSkipped(skip.label);
    }
  };

  const minimal = recede === true && !activeCard && !composerEngaged;
  const needsYou = activeCard !== null;
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!chatDom.inChat(rootRef.current)) return;
    useChatPanel.getState().setGateOpen(needsYou);
    return () => useChatPanel.getState().setGateOpen(false);
  }, [needsYou]);

  const [inPanel, setInPanel] = useState(false);
  useEffect(() => {
    setInPanel(chatDom.inChat(rootRef.current));
  }, []);

  const [hasDraft, setHasDraft] = useState(false);
  const handleInputChange = (hasInput: boolean) => {
    setHasDraft(hasInput);
    onInputChange?.(hasInput);
  };
  const drafting = hasDraft && composerEngaged;
  useEffect(() => {
    if (!chatDom.inChat(rootRef.current)) return;
    followHold.report({ drafting });
    return () => followHold.report({ drafting: false });
  }, [drafting]);

  const note =
    !isNil(skipped) && !activeCard ? (
      <NoteStrip key="skipped" icon={CircleSlash}>
        {skipped.label}
      </NoteStrip>
    ) : showAskStrip ? (
      <NoteStrip
        key="ask"
        icon={Info}
        trailing={
          <NoteStripButton
            onClick={() => skipCard(skip)}
            disabledReason={
              skip?.blocked === true ? sendBlockedReason : undefined
            }
          >
            {t('Skip')}
          </NoteStripButton>
        }
      >
        {t('Answer above, or reply')}
      </NoteStrip>
    ) : null;

  return (
    <div ref={rootRef} className="relative flex flex-col gap-2">
      {activeCard ?? <FollowFinishedNote />}
      {inPanel && <FollowOfferRow />}
      <ChatInput
        isStreaming={activeCard ? false : isStreaming}
        replying={isStreaming}
        replyStopped={replyStopped}
        holdQueued={activeCard !== null}
        onSend={handleSend}
        onStop={onStop}
        onInputChange={handleInputChange}
        minimal={minimal}
        minimalUntilFocus={recede === true && !activeCard}
        onFocusChange={setComposerEngaged}
        placeholder={placeholder ?? t('Reply...')}
        leftActions={modelPicker}
        sendBlockedReason={sendBlockedReason}
        blockedNote={blockedNote}
        note={note}
        banner={banner}
        ref={composerRef}
        chatSession={chatSession}
        autoFocus={autoFocus}
      />
    </div>
  );
}

function rendersCard(toolPart: AnyToolPart): boolean {
  if (toolPart.state === 'input-streaming') return false;
  switch (chatPartUtils.getToolPartName(toolPart)) {
    case 'ap_show_questions':
    case 'ap_show_mcp_reconnect':
    case 'ap_show_project_picker':
      return true;
    case 'ap_show_connection_required':
    case 'ap_show_connection_picker':
      return isConnectionPickerData(toolPart.input as Record<string, unknown>);
    default:
      return false;
  }
}

function BlockingDisplayCard({
  toolPart,
  toolCallId,
  activeQuestions,
  onResolve,
  onSkip,
}: {
  toolPart: AnyToolPart;
  toolCallId: string;
  activeQuestions: MultiQuestion[];
  onResolve: (payload?: Record<string, unknown>) => void;
  onSkip: () => void;
}) {
  const toolName = chatPartUtils.getToolPartName(toolPart);
  const data = toolPart.input as Record<string, unknown>;

  if (toolPart.state === 'input-streaming') {
    return <ChatCardSkeleton />;
  }

  switch (toolName) {
    case 'ap_show_questions':
      return (
        <MultiQuestionForm
          key={toolCallId}
          questions={activeQuestions}
          onSubmit={(text) => onResolve({ answers: text })}
          onDismiss={onSkip}
        />
      );
    case 'ap_show_connection_required':
    case 'ap_show_connection_picker':
      if (!isConnectionPickerData(data)) return null;
      return (
        <ConnectionPickerCard
          picker={data}
          onResolve={onResolve}
          onDismiss={onSkip}
        />
      );
    case 'ap_show_mcp_reconnect':
      return (
        <McpReconnectCard
          reconnect={data as unknown as McpReconnectData}
          onResolve={onResolve}
          onDismiss={onSkip}
        />
      );
    case 'ap_show_project_picker':
      return (
        <ProjectPickerCard
          picker={data as unknown as ProjectPickerData}
          onResolve={onResolve}
          onDismiss={onSkip}
        />
      );
    default:
      return null;
  }
}

type ChatBottomBarProps = {
  isStreaming: boolean;
  onSend: (
    text: string,
    files?: File[],
    options?: { pageContext?: AgentPageContext | null },
  ) => void;
  onStop: () => void;
  onInputChange?: (hasInput: boolean) => void;
  modelPicker?: ReactNode;
  sendBlockedReason?: string;
  blockedNote?: ComposerNote | null;
  lastAssistantMessage: ChatUIMessage | undefined;
  lastMessageId: string | undefined;
  placeholder?: string;
  banner?: ReactNode;
  recede?: boolean;
  composerRef?: React.Ref<ComposerHandle>;
  chatSession?: number;
  autoFocus?: boolean;
  replyStopped?: boolean;
};

const SKIPPED_VISIBLE_MS = 2500;
