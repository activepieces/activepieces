import { isNil } from '@activepieces/core-utils';
import { AgentPageContext } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowUp,
  Clock,
  Info,
  Mic,
  Paperclip,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import { toast } from 'sonner';

import { Shortcut } from '@/components/custom/shortcut';
import {
  FileUpload,
  FileUploadTrigger,
  useFileUploadDragging,
  useFileUploadPicker,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AdminContextChip } from '@/features/chat/components/admin-context-chip';
import {
  NoteStrip,
  NoteStripButton,
} from '@/features/chat/components/note-strip';
import { VoiceWaveformBars } from '@/features/chat/components/voice-waveform';
import { adminPageDismissal } from '@/features/chat/lib/admin-page-dismissal';
import { adminPageUtils } from '@/features/chat/lib/admin-pages';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { useChatDropZone } from '@/features/chat/lib/chat-drop-zone';
import {
  chatFileUtils,
  FileRefusal,
} from '@/features/chat/lib/chat-file-utils';
import { composerCarry } from '@/features/chat/lib/composer-carry';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { pageContextUtils } from '@/features/chat/lib/page-context';
import { secretDetector } from '@/features/chat/lib/secret-detector';
import { useVoiceInput } from '@/features/chat/lib/use-voice-input';
import { cn } from '@/lib/utils';

import { ComposerFileChip, ComposerFileRow } from './file-chip';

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
  composerMenu,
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
  onSend: (
    text: string,
    files?: File[],
    options?: SendOptions,
  ) => Promise<boolean>;
  onStop?: () => void;
  onInputChange?: (hasInput: boolean) => void;
  placeholder: string;
  leftActions?: React.ReactNode;
  composerMenu?: ComposerMenu;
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
  const { pathname } = useLocation();
  const matchedAdminPage = adminPageUtils.match(pathname);
  const pageHidden = adminPageDismissal.useIsDismissed(matchedAdminPage?.key);
  const adminPage =
    pageHidden || !matchedAdminPage?.readable ? null : matchedAdminPage;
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
  const failedDraftRef = useRef<Draft | null>(null);
  const activeQueued = queued?.chatSession === chatSession ? queued : null;

  const reportHasInput = useCallback(
    (text: string) => {
      const hasInput = text.trim().length > 0;
      if (hasInput === lastHasInputRef.current) return;
      lastHasInputRef.current = hasInput;
      onInputChange?.(hasInput);
    },
    [onInputChange],
  );

  const handleValueChange = useCallback(
    (v: string) => {
      setValue(v);
      setNotice((current) => (current === 'heldForCard' ? null : current));
      reportHasInput(v);
    },
    [reportHasInput],
  );

  const updateFocus = (next: boolean) => {
    setFocused(next);
    onFocusChange?.(next);
  };

  useImperativeHandle(
    ref,
    () => ({
      fill: (text: string) => {
        caretToEndRef.current = true;
        setNotice(null);
        handleValueChange(text);
      },
      dropFailedDraft: () => {
        const draft = failedDraftRef.current;
        failedDraftRef.current = null;
        if (isNil(draft)) return;
        const rest = withoutDraft({ value, files: attachedFiles, draft });
        handleValueChange(rest.text);
        setAttachedFiles(rest.files);
      },
    }),
    [handleValueChange, value, attachedFiles],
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
    updateFocus(false);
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

  const putBack = useCallback(
    (item: Draft) => {
      caretToEndRef.current = true;
      setValue((current) =>
        [item.text, current].filter((part) => part.length > 0).join('\n'),
      );
      if (item.text.trim().length > 0) reportHasInput(item.text);
      setAttachedFiles((prev) => [...item.files, ...prev]);
    },
    [reportHasInput],
  );

  const restoreQueued = useCallback(
    (item: QueuedMessage) => {
      setQueued(null);
      putBack(item);
    },
    [putBack],
  );

  const restoreFailed = useCallback(
    (draft: Draft) => {
      failedDraftRef.current = draft;
      putBack(draft);
    },
    [putBack],
  );

  const sendRef = useRef(onSend);
  sendRef.current = onSend;
  const send = useCallback(
    (draft: Draft, options?: SendOptions) => {
      sendRef
        .current(
          draft.text,
          draft.files.length > 0 ? draft.files : undefined,
          options,
        )
        .then((sent) => {
          if (!sent) restoreFailed(draft);
        })
        .catch(() => restoreFailed(draft));
    },
    [restoreFailed],
  );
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
    send(activeQueued, { pageContext: activeQueued.pageContext });
  }, [
    activeQueued,
    holdQueued,
    replying,
    replyStopped,
    sendBlockedReason,
    restoreQueued,
    send,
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
    failedDraftRef.current = null;
    if (isStreaming) {
      setQueued({
        text,
        files: attachedFiles,
        chatSession,
        pageContext: pageContextUtils.current(),
      });
    } else {
      send({ text, files: attachedFiles });
    }
    handleValueChange('');
    setAttachedFiles([]);
  }, [
    isRecording,
    isStreaming,
    value,
    attachedFiles,
    send,
    sendBlockedReason,
    activeQueued,
    chatSession,
    handleValueChange,
  ]);

  const handleFilesAdded = useCallback((files: File[]) => {
    const checked = files.map((file) => ({
      file,
      reason: chatFileUtils.refusalOf({ file }),
    }));
    const accepted = checked
      .filter(({ reason }) => isNil(reason))
      .map(({ file }) => file);
    const refused = checked.flatMap(({ file, reason }): RefusedFile[] =>
      isNil(reason) ? [] : [{ name: file.name, reason }],
    );
    if (refused.length > 0) showRefused({ refused });
    setAttachedFiles((prev) => [...prev, ...accepted]);
  }, []);

  const canSend = value.trim().length > 0 || attachedFiles.length > 0;
  const sendOn =
    canSend && !isRecording && isNil(sendBlockedReason) && isNil(activeQueued);
  const showStop = isStreaming && onStop !== undefined;

  const showToolbar =
    !minimalUntilFocus || focused || isRecording || value.trim().length > 0;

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
  ) : secretDetector.containsSecret(value) ? (
    <NoteStrip key="secret" icon={TriangleAlert} tone="warning">
      {t('Avoid pasting API keys in chat.')}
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
      <FileUpload
        onFilesAdded={handleFilesAdded}
        dropZone={dropZone}
        accept={chatFileUtils.ACCEPT}
      >
        <ComposerSurface
          boxRef={boxRef}
          minimal={minimal}
          isLoading={isStreaming}
          value={value}
          onValueChange={handleValueChange}
          onSubmit={handleSubmit}
        >
          <ComposerFileRow>
            <AnimatePresence initial={false}>
              {adminPage && (
                <AdminContextChip
                  key="admin-page"
                  pageName={adminPage.name}
                  onRemove={() => adminPageDismissal.dismiss(adminPage.key)}
                />
              )}
              {attachedFiles.map((file) => (
                <ComposerFileChip
                  key={fileKeyOf({ file })}
                  file={file}
                  onRemove={() =>
                    setAttachedFiles((prev) => prev.filter((f) => f !== file))
                  }
                />
              ))}
            </AnimatePresence>
          </ComposerFileRow>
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
              onFocus={() => updateFocus(true)}
              onBlur={() => updateFocus(false)}
            />
          )}
          {showToolbar && (
            <PromptInputActions className="h-8 min-w-0 gap-1">
              {composerMenu ? (
                <ComposerAddMenu menu={composerMenu} />
              ) : (
                <PromptInputAction tooltip={t('Attach files')}>
                  <FileUploadTrigger asChild>
                    <button
                      type="button"
                      aria-label={t('Attach files')}
                      className={ICON_BUTTON_CLASS}
                    >
                      <Paperclip className="size-4" />
                    </button>
                  </FileUploadTrigger>
                </PromptInputAction>
              )}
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
        'resize-none rounded-none border-none py-0 pt-1.5 placeholder:text-gray-9',
        compact && 'min-h-6',
      )}
      {...props}
    />
  );
}

const INPUT_AREA_CLASS = 'min-h-11 px-1.75 pt-1.5 text-base leading-5.5';
function ComposerAddMenu({ menu }: { menu: ComposerMenu }) {
  const openFiles = useFileUploadPicker();
  return (
    <DropdownMenu modal={false}>
      <PromptInputAction tooltip={t('Add files and tools')}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('Add files and tools')}
            data-testid="composer-add-menu"
            className={cn(
              ICON_BUTTON_CLASS,
              'relative data-[state=open]:bg-gray-3',
            )}
          >
            <Plus className="size-4" />
            {menu.active && (
              <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-accent-10" />
            )}
          </button>
        </DropdownMenuTrigger>
      </PromptInputAction>
      <DropdownMenuContent
        align="start"
        side="top"
        className="w-72"
        data-testid="tool-sources-menu"
      >
        <DropdownMenuItem onSelect={openFiles}>
          <Paperclip className="size-4" />
          {t('Add files')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {menu.items}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const ICON_BUTTON_CLASS = cn(
  'flex size-9 shrink-0 sm:size-8 cursor-pointer items-center justify-center rounded-full text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3',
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

function showRefused({ refused }: { refused: RefusedFile[] }) {
  if (refused.length === 1) {
    const [file] = refused;
    toast(t("Couldn't add {name}", { name: file.name }), {
      description:
        file.reason === 'size'
          ? t('Files must be {size} or smaller.', {
              size: chatFileUtils.MAX_SIZE_LABEL,
            })
          : t('Chat takes {types}.', { types: chatFileUtils.TYPES_LABEL }),
    });
    return;
  }
  toast(t("{count} files couldn't be added", { count: refused.length }), {
    description: (
      <ul>
        {refused.map((file, index) => (
          <li key={index} className="flex min-w-0 gap-1">
            <span className="truncate">{file.name}</span>
            <span className="shrink-0">
              ·{' '}
              {file.reason === 'size'
                ? t('Over {size}', { size: chatFileUtils.MAX_SIZE_LABEL })
                : t('Type not supported')}
            </span>
          </li>
        ))}
      </ul>
    ),
  });
}

function queuedLabelOf({ queued }: { queued: QueuedMessage }): string {
  if (queued.text.length > 0) return queued.text;
  return queued.files.length === 1
    ? queued.files[0].name
    : t('{count} files', { count: queued.files.length });
}

function withoutDraft({
  value,
  files,
  draft,
}: {
  value: string;
  files: File[];
  draft: Draft;
}): Draft {
  const keptFiles = files.filter((f) => !draft.files.includes(f));
  if (draft.text.length === 0) return { text: value, files: keptFiles };
  if (value !== draft.text && !value.startsWith(`${draft.text}\n`)) {
    return { text: value, files: keptFiles };
  }
  return { text: value.slice(draft.text.length + 1), files: keptFiles };
}

type QueuedMessage = {
  text: string;
  files: File[];
  chatSession: number;
  pageContext: AgentPageContext | null;
};

type SendOptions = { pageContext?: AgentPageContext | null };

type Draft = { text: string; files: File[] };

type RefusedFile = { name: string; reason: FileRefusal };

export type ComposerNote = {
  text: string;
  action?: { label: string; onClick: () => void };
};

type ComposerNotice = 'alreadyQueued' | 'heldForCard';

export type ComposerHandle = {
  fill: (text: string) => void;
  dropFailedDraft: () => void;
};

type ComposerMenu = { items: React.ReactNode; active: boolean };
