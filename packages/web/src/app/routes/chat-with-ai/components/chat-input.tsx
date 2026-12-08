import { isNil } from '@activepieces/core-utils';
import { AgentPageContext } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowUp,
  Clock,
  Info,
  Mic,
  Paperclip,
  TriangleAlert,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';

import { Shortcut } from '@/components/custom/shortcut';
import {
  FileUpload,
  FileUploadTrigger,
  useFileUploadDragging,
} from '@/components/prompt-kit/file-upload';
import {
  PromptInput,
  PromptInputAction,
  PromptInputActions,
  PromptInputTextarea,
  PromptInputTextareaProps,
} from '@/components/prompt-kit/prompt-input';
import { Button } from '@/components/ui/button';
import {
  NoteStrip,
  NoteStripButton,
} from '@/features/chat/components/note-strip';
import { VoiceWaveformBars } from '@/features/chat/components/voice-waveform';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { useChatDropZone } from '@/features/chat/lib/chat-drop-zone';
import { composerCarry } from '@/features/chat/lib/composer-carry';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { pageContextUtils } from '@/features/chat/lib/page-context';
import { useVoiceInput } from '@/features/chat/lib/use-voice-input';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { cn } from '@/lib/utils';

export function ChatInput({
  ref,
  isStreaming,
  replying = isStreaming,
  replyStopped = false,
  holdQueued = false,
  chatSession = 0,
  onSend,
  onStop,
  onInputChange,
  placeholder,
  leftActions,
  minimal = false,
  minimalUntilFocus = false,
  onFocusChange,
  sendBlockedReason,
  blockedNote,
  note,
  banner,
  autoFocus,
}: {
  ref?: React.Ref<ComposerHandle>;
  isStreaming: boolean;
  replying?: boolean;
  replyStopped?: boolean;
  holdQueued?: boolean;
  chatSession?: number;
  onSend: (text: string, files?: File[], options?: SendOptions) => void;
  onStop?: () => void;
  onInputChange?: (hasInput: boolean) => void;
  placeholder: string;
  leftActions?: React.ReactNode;
  minimal?: boolean;
  minimalUntilFocus?: boolean;
  onFocusChange?: (focused: boolean) => void;
  sendBlockedReason?: string;
  blockedNote?: ComposerNote | null;
  note?: React.ReactNode;
  banner?: React.ReactNode;
  autoFocus?: boolean;
}) {
  const [initialCarry] = useState(() => composerCarry.peekCarried());
  const [value, setValue] = useState(initialCarry?.text ?? '');
  const [focused, setFocused] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<File[]>(
    initialCarry?.files ?? [],
  );
  const [interimText, setInterimText] = useState('');
  const [returnToTextarea, setReturnToTextarea] = useState(false);
  const [queued, setQueued] = useState<QueuedMessage | null>(null);
  const [notice, setNotice] = useState<ComposerNotice | null>(null);
  const [wasHolding, setWasHolding] = useState(holdQueued);
  if (wasHolding !== holdQueued) {
    setWasHolding(holdQueued);
    if (!holdQueued && notice === 'heldForCard') setNotice(null);
  }
  const lastHasInputRef = useRef(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const ownerDropZone = useChatDropZone();
  const dropZone = useCallback(
    () => ownerDropZone?.() ?? boxRef.current,
    [ownerDropZone],
  );
  const caretToEndRef = useRef(false);
  const activeQueued = queued?.chatSession === chatSession ? queued : null;

  const handleValueChange = useCallback(
    (v: string) => {
      setValue(v);
      setNotice((current) => (current === 'heldForCard' ? null : current));
      const hasInput = v.trim().length > 0;
      if (hasInput !== lastHasInputRef.current) {
        lastHasInputRef.current = hasInput;
        onInputChange?.(hasInput);
      }
    },
    [onInputChange],
  );

  useImperativeHandle(
    ref,
    () => ({
      fill: (text: string) => {
        caretToEndRef.current = true;
        setNotice(null);
        handleValueChange(text);
      },
    }),
    [handleValueChange],
  );

  useEffect(() => {
    if (initialCarry === null) return;
    composerCarry.clearCarried();
  }, [initialCarry]);

  useEffect(() => {
    if (!caretToEndRef.current) return;
    caretToEndRef.current = false;
    const textarea = shellRef.current?.querySelector('textarea');
    textarea?.focus();
    textarea?.setSelectionRange(value.length, value.length);
  }, [value]);

  const handleTranscript = useCallback((text: string) => {
    setValue((prev) => {
      const separator = prev.length > 0 ? ' ' : '';
      return prev + separator + text;
    });
    setInterimText('');
  }, []);

  const handleVoiceError = useCallback((messageKey: string) => {
    toast.error(t(messageKey));
    setInterimText('');
  }, []);

  const {
    isRecording,
    isSupported: isVoiceSupported,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceInput({
    onTranscript: handleTranscript,
    onInterim: setInterimText,
    onError: handleVoiceError,
  });

  const beginListening = () => {
    setFocused(false);
    onFocusChange?.(false);
    startRecording();
  };

  const [wasRecording, setWasRecording] = useState(isRecording);
  if (wasRecording !== isRecording) {
    setWasRecording(isRecording);
    if (!isRecording) setReturnToTextarea(true);
  }

  useEffect(() => {
    if (!isRecording) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !chatDom.escapeFree(event)) return;
      chatDom.claimEscape(event);
      cancelRecording();
      setInterimText('');
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [isRecording, cancelRecording]);

  useEffect(() => {
    if (isNil(activeQueued) || !chatDom.inChat(shellRef.current)) return;
    composerCarry.reportQueued({
      message: { text: activeQueued.text, files: activeQueued.files },
    });
    return () => composerCarry.reportQueued({ message: null });
  }, [activeQueued]);

  const restoreQueued = useCallback(
    (item: QueuedMessage) => {
      setQueued(null);
      caretToEndRef.current = true;
      setValue((current) => {
        const joined = [item.text, current]
          .filter((part) => part.length > 0)
          .join('\n');
        const hasInput = joined.trim().length > 0;
        if (hasInput !== lastHasInputRef.current) {
          lastHasInputRef.current = hasInput;
          onInputChange?.(hasInput);
        }
        return joined;
      });
      setAttachedFiles((prev) => [...item.files, ...prev]);
    },
    [onInputChange],
  );

  const sendQueuedRef = useRef(onSend);
  sendQueuedRef.current = onSend;
  useEffect(() => {
    if (isNil(activeQueued)) return;
    if (holdQueued) {
      restoreQueued(activeQueued);
      setNotice('heldForCard');
      return;
    }
    if (replying) return;
    if (replyStopped || !isNil(sendBlockedReason)) {
      restoreQueued(activeQueued);
      return;
    }
    setQueued(null);
    sendQueuedRef.current(
      activeQueued.text,
      activeQueued.files.length > 0 ? activeQueued.files : undefined,
      { pageContext: activeQueued.pageContext },
    );
  }, [
    activeQueued,
    holdQueued,
    replying,
    replyStopped,
    sendBlockedReason,
    restoreQueued,
  ]);

  const cancelQueued = () => {
    if (isNil(activeQueued)) return;
    setNotice(null);
    restoreQueued(activeQueued);
  };

  const handleSubmit = useCallback(() => {
    const text = value.trim();
    if (
      isRecording ||
      !isNil(sendBlockedReason) ||
      (!text && attachedFiles.length === 0)
    ) {
      return;
    }
    if (isStreaming && !isNil(activeQueued)) {
      setNotice('alreadyQueued');
      return;
    }
    setNotice(null);
    if (isStreaming) {
      setQueued({
        text,
        files: attachedFiles,
        chatSession,
        pageContext: pageContextUtils.current(),
      });
    } else {
      onSend(text, attachedFiles.length > 0 ? attachedFiles : undefined);
    }
    handleValueChange('');
    setAttachedFiles([]);
  }, [
    isRecording,
    isStreaming,
    value,
    attachedFiles,
    onSend,
    sendBlockedReason,
    activeQueued,
    chatSession,
    handleValueChange,
  ]);

  const handleFilesAdded = useCallback((files: File[]) => {
    setAttachedFiles((prev) => [...prev, ...files]);
  }, []);

  const canSend = value.trim().length > 0 || attachedFiles.length > 0;
  const sendOn =
    canSend && !isRecording && isNil(sendBlockedReason) && isNil(activeQueued);
  const showStop = isStreaming && onStop !== undefined;

  const showToolbar =
    !minimalUntilFocus || focused || isRecording || value.trim().length > 0;

  const reduced = useReducedMotion();

  const strip = !isNil(blockedNote) ? (
    <NoteStrip
      key="blocked"
      icon={TriangleAlert}
      tone="warning"
      trailing={
        blockedNote.action === undefined ? undefined : (
          <NoteStripButton onClick={blockedNote.action.onClick}>
            {blockedNote.action.label}
          </NoteStripButton>
        )
      }
    >
      {blockedNote.text}
    </NoteStrip>
  ) : !isNil(activeQueued) ? (
    <NoteStrip
      key="queued"
      icon={Clock}
      secondary={
        notice === 'alreadyQueued' ? undefined : t('Sends when the reply ends')
      }
      dismissLabel={t('Cancel queued message')}
      onDismiss={cancelQueued}
    >
      {notice === 'alreadyQueued'
        ? t('One message is already waiting. Cancel it to change it.')
        : queuedLabelOf({ queued: activeQueued })}
    </NoteStrip>
  ) : holdQueued && notice === 'heldForCard' ? (
    <NoteStrip key="held" icon={Info}>
      {t('Moved back because the AI is waiting for your answer.')}
    </NoteStrip>
  ) : (
    note ?? banner ?? null
  );

  const sendReason =
    sendBlockedReason ??
    (isRecording
      ? t('Stop listening to send')
      : !isNil(activeQueued)
      ? t('One message is already waiting. Cancel it to change it.')
      : undefined);

  return (
    <div ref={shellRef} className="contents">
      <div
        role="status"
        aria-live="polite"
        className="grid *:col-start-1 *:row-start-1 empty:absolute"
      >
        <AnimatePresence initial={false}>{strip}</AnimatePresence>
      </div>
      <FileUpload onFilesAdded={handleFilesAdded} dropZone={dropZone} multiple>
        <ComposerSurface
          boxRef={boxRef}
          minimal={minimal}
          isLoading={isStreaming}
          value={value}
          onValueChange={handleValueChange}
          onSubmit={handleSubmit}
        >
          {attachedFiles.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachedFiles.map((file) => (
                <motion.div
                  key={fileKeyOf({ file })}
                  className="flex items-center gap-2 rounded-xl border bg-gray-3/50 px-3 py-1.5 text-sm"
                  onClick={(e) => e.stopPropagation()}
                  initial={{ opacity: 0, scale: reduced ? 1 : 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
                >
                  <Paperclip className="size-3.5 shrink-0 text-gray-11" />
                  <span className="max-w-[150px] truncate text-gray-12/80">
                    {file.name}
                  </span>
                  <button
                    type="button"
                    aria-label={t('Remove file')}
                    onClick={() =>
                      setAttachedFiles((prev) => prev.filter((f) => f !== file))
                    }
                    className="text-gray-11 hover:text-gray-12 rounded-full p-0.5 transition-colors duration-(--dur-micro) ease-[ease]"
                  >
                    <X className="size-3.5" />
                  </button>
                </motion.div>
              ))}
            </div>
          )}
          {isRecording ? (
            <div
              className={cn(
                INPUT_AREA_CLASS,
                'whitespace-pre-wrap break-words text-gray-12',
              )}
            >
              {interimText || (
                <span className="text-gray-11">{t('Listening...')}</span>
              )}
            </div>
          ) : (
            <ComposerTextarea
              autoFocus={returnToTextarea || (autoFocus ?? !minimalUntilFocus)}
              placeholder={placeholder}
              compact={!showToolbar}
              onFocus={() => {
                setFocused(true);
                onFocusChange?.(true);
              }}
              onBlur={() => {
                setFocused(false);
                onFocusChange?.(false);
              }}
            />
          )}
          {showToolbar && (
            <PromptInputActions className="h-8 min-w-0 gap-1">
              <PromptInputAction tooltip={t('Attach files')}>
                <FileUploadTrigger asChild>
                  <button
                    type="button"
                    aria-label={t('Attach files')}
                    className={cn(ICON_BUTTON_CLASS, 'hover:bg-gray-3')}
                  >
                    <Paperclip className="size-4" />
                  </button>
                </FileUploadTrigger>
              </PromptInputAction>
              {leftActions}
              <div className="flex-1" />
              {isRecording ? (
                <Button
                  variant="outline"
                  className="h-8 shrink-0 gap-1.5 rounded-full px-3"
                  aria-label={t('Stop recording')}
                  autoFocus
                  onClick={stopRecording}
                >
                  <VoiceWaveformBars />
                  <span className="text-xs font-medium">{t('Stop')}</span>
                </Button>
              ) : (
                <PromptInputAction tooltip={t('Voice input')}>
                  <button
                    type="button"
                    aria-label={t('Voice input')}
                    onClick={beginListening}
                    className={cn(
                      ICON_BUTTON_CLASS,
                      'hover:bg-gray-3',
                      !isVoiceSupported && 'invisible',
                    )}
                  >
                    <Mic className="size-4" />
                  </button>
                </PromptInputAction>
              )}
              <PromptInputAction
                tooltip={
                  showStop ? (
                    <span className="flex items-center gap-2">
                      {t('Stop')}
                      <Shortcut variant="compact" shortcutKey="Esc" />
                    </span>
                  ) : (
                    sendReason ?? t('Send message')
                  )
                }
              >
                <button
                  type="button"
                  aria-label={showStop ? t('Stop') : t('Send message')}
                  onClick={
                    showStop ? onStop : sendOn ? handleSubmit : undefined
                  }
                  aria-disabled={!showStop && !sendOn}
                  className={cn(
                    'flex size-9 shrink-0 sm:size-8 items-center justify-center rounded-full text-on-accent transition-colors duration-(--dur-micro) ease-[ease]',
                    focusRing,
                    showStop || sendOn
                      ? 'cursor-pointer bg-accent-9 hover:bg-accent-10'
                      : 'cursor-default bg-gray-4 text-gray-9',
                  )}
                >
                  {showStop ? (
                    <span className="size-2.5 rounded-xs bg-on-accent" />
                  ) : (
                    <ArrowUp className="size-3.5" />
                  )}
                </button>
              </PromptInputAction>
            </PromptInputActions>
          )}
        </ComposerSurface>
      </FileUpload>
    </div>
  );
}

function ComposerSurface({
  minimal,
  boxRef,
  children,
  ...promptProps
}: {
  minimal: boolean;
  boxRef: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
  isLoading: boolean;
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const dragging = useFileUploadDragging();
  return (
    <PromptInput
      {...promptProps}
      ref={boxRef}
      maxHeight={COMPOSER_MAX_HEIGHT_PX}
      className={cn(
        'flex flex-col gap-2 rounded-2xl border border-gray-6 bg-panel p-3 shadow-[0_2px_10px_-6px_rgb(13_13_13/0.08)] transition-colors duration-(--dur-micro) ease-[ease] hover:border-gray-8 focus-within:border-gray-8',
        minimal &&
          'border-transparent bg-transparent shadow-none hover:border-transparent hover:bg-gray-3/30',
        dragging &&
          'border-2 border-accent-8 bg-accent-2 p-2.75 hover:border-accent-8 focus-within:border-accent-8',
      )}
    >
      {children}
    </PromptInput>
  );
}

function ComposerTextarea({
  placeholder,
  compact,
  ...props
}: {
  placeholder: string;
  compact: boolean;
} & Omit<PromptInputTextareaProps, 'placeholder'>) {
  const dragging = useFileUploadDragging();
  return (
    <PromptInputTextarea
      data-chat-composer=""
      placeholder={dragging ? t('Drop files here') : placeholder}
      className={cn(
        INPUT_AREA_CLASS,
        'resize-none rounded-none border-none px-1.75 py-0 pt-1.5 placeholder:text-gray-9',
        compact && 'min-h-6',
      )}
      {...props}
    />
  );
}

const INPUT_AREA_CLASS = 'min-h-11 px-1.75 pt-1.5 text-base leading-5.5';
const ICON_BUTTON_CLASS = cn(
  'flex size-9 shrink-0 sm:size-8 cursor-pointer items-center justify-center rounded-full text-gray-11 transition-colors duration-(--dur-micro) ease-[ease]',
  focusRing,
);
const COMPOSER_MAX_HEIGHT_PX = 182;

const fileKeys = new WeakMap<File, number>();
let nextFileKey = 0;

function fileKeyOf({ file }: { file: File }): number {
  const known = fileKeys.get(file);
  if (known !== undefined) return known;
  nextFileKey += 1;
  fileKeys.set(file, nextFileKey);
  return nextFileKey;
}

function queuedLabelOf({ queued }: { queued: QueuedMessage }): string {
  if (queued.text.length > 0) return queued.text;
  return queued.files.length === 1
    ? queued.files[0].name
    : t('{count} files', { count: queued.files.length });
}

type QueuedMessage = {
  text: string;
  files: File[];
  chatSession: number;
  pageContext: AgentPageContext | null;
};

type SendOptions = { pageContext?: AgentPageContext | null };

export type ComposerNote = {
  text: string;
  action?: { label: string; onClick: () => void };
};

type ComposerNotice = 'alreadyQueued' | 'heldForCard';

export type ComposerHandle = { fill: (text: string) => void };
