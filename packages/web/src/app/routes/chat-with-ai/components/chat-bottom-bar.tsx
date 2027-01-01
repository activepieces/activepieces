import { isNil } from '@activepieces/core-utils';
import { AgentPageContext } from '@activepieces/shared';
import { t } from 'i18next';
import { CircleSlash } from 'lucide-react';
import { ReactNode, useEffect, useRef, useState } from 'react';

import { NoteStrip } from '@/features/chat/components/note-strip';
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

import { adminChangeFormat } from '../lib/admin-change-format';
import {
  isConnectionPickerData,
  ProjectPickerData,
} from '../lib/message-parsers';
import { skippedLabelOf } from '../lib/skipped-label';

import { ActionPreviewCard } from './action-preview-card';
import { BrowserConnectCard } from './browser-cards';
import { ChatCardSkeleton } from './chat-card-primitives';
import { ChatInput, ComposerHandle, ComposerNote } from './chat-input';
import { ConnectionPickerCard } from './connection-picker-card';
import { FollowFinishedNote } from './follow-finished-note';
import { FollowOfferRow } from './follow-offer-row';
import { McpReconnectCard, McpReconnectData } from './mcp-reconnect-card';
import { MultiQuestionForm, QuestionFormHandle } from './multi-question-form';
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
  const [skipped, setSkipped] = useState<{ label: string } | null>(null);
  useEffect(() => {
    if (isNil(skipped)) return;
    const timer = setTimeout(() => setSkipped(null), SKIPPED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [skipped]);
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
  const questionForm = useRef<QuestionFormHandle>(null);
  const dismissLastForm = () => {
    if (lastMessageId) dismissForm(lastMessageId);
  };

  let activeCard: ReactNode = null;
  let skip: { label: string; run: () => void; blocked: boolean } | null = null;

  if (pendingActionPreview) {
    const gateId =
      pendingActionPreview.gateId ?? pendingActionPreview.toolCallId;
    skip = {
      label: pendingActionPreview.adminChange
        ? adminChangeFormat.skipped(pendingActionPreview.adminChange)
        : t('Skipped running {name}', {
            name: pendingActionPreview.actionDisplayName,
          }),
      run: () => rejectGate(gateId, { restoreOnFailure: false }),
      blocked: false,
    };
    activeCard = (
      <ActionPreviewCard
        key={gateId}
        preview={pendingActionPreview}
        onRun={() => approveGate(gateId)}
        onCancel={() => rejectGate(gateId)}
      />
    );
  } else if (activeDisplayTool) {
    const toolCallId = chatPartUtils.getToolCallId(activeDisplayTool);
    skip = {
      label: skippedLabelOf(activeDisplayTool),
      run: () => rejectGate(toolCallId),
      blocked: false,
    };
    activeCard = (
      <BlockingDisplayCard
        toolPart={activeDisplayTool}
        toolCallId={toolCallId}
        activeQuestions={activeQuestions}
        questionForm={questionForm}
        onResolve={(payload) => approveGate(toolCallId, payload)}
        onSkip={skipCard}
      />
    );
  } else if (hasActiveForm && !isStreaming) {
    skip = {
      label: t('Skipped the questions'),
      run: () => {
        dismissLastForm();
        onSend(t('Skip these questions')).catch(() => undefined);
      },
      blocked: sendBlocked,
    };
    activeCard = (
      <MultiQuestionForm
        key={lastMessageId}
        ref={questionForm}
        questions={activeQuestions}
        blockedReason={sendBlockedReason}
        onSubmit={(text) => {
          dismissLastForm();
          onSend(text).catch(() => undefined);
        }}
        onDismiss={skipCard}
      />
    );
  }

  function skipCard() {
    if (isNil(skip) || skip.blocked) return;
    skip.run();
    setSkipped({ label: skip.label });
    rootRef.current?.querySelector('textarea')?.focus();
  }

  const handleSend = (
    text: string,
    files?: File[],
    options?: { pageContext?: AgentPageContext | null },
  ) => {
    if (!files?.length && questionForm.current?.answerWith(text)) {
      return Promise.resolve(true);
    }
    const sent = onSend(text, files, options);
    if (skip && !skip.blocked) {
      if (activeDisplayTool || pendingActionPreview) {
        skip.run();
        setSkipped({ label: skip.label });
      } else dismissLastForm();
    }
    return sent;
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
        placeholder={
          activeCard ? t('Or type a reply…') : placeholder ?? t('Reply...')
        }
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

function BlockingDisplayCard({
  toolPart,
  toolCallId,
  activeQuestions,
  questionForm,
  onResolve,
  onSkip,
}: {
  toolPart: AnyToolPart;
  toolCallId: string;
  activeQuestions: MultiQuestion[];
  questionForm: React.Ref<QuestionFormHandle>;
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
          ref={questionForm}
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
    case 'ap_show_browser_connect':
      return <BrowserConnectCard onResolve={onResolve} onDismiss={onSkip} />;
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
  ) => Promise<boolean>;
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
