import {
  BrowserSessionEndReason,
  BrowserSessionState,
  BrowserSessionStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Globe, X } from 'lucide-react';
import { useContext, useState } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { BrowserConnectDialog } from '@/features/browser/components/browser-connect-dialog';
import { BrowserPanelBody } from '@/features/browser/components/browser-panel-body';
import { browserHooks } from '@/features/browser/hooks/browser-hooks';
import { useChatStoreContext } from '@/features/chat/lib/chat-store-context';
import { useIsMobile } from '@/hooks/use-mobile';

import { PreviewIconButton } from './previews/preview-card';
import { TaskPanelSlotContext } from './task-panel';

export function BrowserPanelHost({
  conversationId,
  status,
  helpRequested,
  takeOverAllowed,
  onSend,
}: {
  conversationId: string | null;
  status: BrowserSessionStatus | undefined;
  helpRequested: boolean;
  takeOverAllowed: boolean;
  onSend: (text: string) => void;
}) {
  const panelSlot = useContext(TaskPanelSlotContext);
  const dismissedKey = useChatStoreContext((s) => s.browserPanelDismissedKey);
  const taskPanelOpen = useChatStoreContext(
    (s) => s.taskPanelToolCallId !== null,
  );
  const docked = !useIsMobile();
  const dismissPanel = useChatStoreContext((s) => s.dismissBrowserPanel);

  if (
    !panelSlot ||
    conversationId === null ||
    status?.state !== BrowserSessionState.RUNNING ||
    taskPanelOpen ||
    dismissedKey === status.maxDeadline
  ) {
    return null;
  }

  const body = (
    <BrowserPanelBody
      conversationId={conversationId}
      status={status}
      helpRequested={helpRequested}
      takeOverAllowed={takeOverAllowed}
      onDone={() => onSend(t("I'm done in the browser, please continue."))}
      headerAction={
        <PreviewIconButton
          icon={X}
          label={t('Hide')}
          onClick={() => dismissPanel(status.maxDeadline)}
        />
      }
    />
  );

  if (!docked) {
    return createPortal(
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) dismissPanel(status.maxDeadline);
        }}
      >
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          className="flex h-[80vh] max-w-3xl flex-col gap-0 p-0"
        >
          <DialogTitle className="sr-only">{t('Browser')}</DialogTitle>
          {body}
        </DialogContent>
      </Dialog>,
      panelSlot,
    );
  }

  return createPortal(
    <aside className="flex h-full w-[45%] min-w-[360px] max-w-[760px] shrink-0 flex-col border-l bg-panel">
      {body}
    </aside>,
    panelSlot,
  );
}

export function BrowserComposerButton({
  status,
}: {
  status: BrowserSessionStatus | undefined;
}) {
  const [connectOpen, setConnectOpen] = useState(false);
  const available = browserHooks.useAvailable();
  const dismissedKey = useChatStoreContext((s) => s.browserPanelDismissedKey);
  const taskPanelOpen = useChatStoreContext(
    (s) => s.taskPanelToolCallId !== null,
  );
  const showPanel = useChatStoreContext((s) => s.showBrowserPanel);

  if (!available) return null;

  const hiddenSession =
    status?.state === BrowserSessionState.RUNNING &&
    (dismissedKey === status.maxDeadline || taskPanelOpen);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="gap-1.5 text-gray-11"
        onClick={hiddenSession ? showPanel : () => setConnectOpen(true)}
      >
        <Globe className="size-3.5" />
        {hiddenSession ? t('Show browser') : t('Browser')}
      </Button>
      <BrowserConnectDialog
        scope="user"
        open={connectOpen}
        onOpenChange={setConnectOpen}
      />
    </>
  );
}

export function BrowserEndedNotice({
  status,
}: {
  status: BrowserSessionStatus | undefined;
}) {
  if (status?.state !== BrowserSessionState.ENDED) return null;
  return (
    <div className="flex items-center gap-1.5 py-2 text-xs text-gray-11">
      <Globe className="size-3.5 shrink-0" />
      <span>{endReasonText({ reason: status.reason })}</span>
    </div>
  );
}

function endReasonText({
  reason,
}: {
  reason: BrowserSessionEndReason;
}): string {
  switch (reason) {
    case BrowserSessionEndReason.CLOSED_BY_USER:
      return t('You closed the browser');
    case BrowserSessionEndReason.CLOSED_BY_AGENT:
      return t('The agent closed the browser');
    case BrowserSessionEndReason.CLOSED_BY_PLATFORM:
      return t('The browser was closed because its connection changed');
    case BrowserSessionEndReason.IDLE_TIMEOUT:
      return t('The browser closed after being idle');
    case BrowserSessionEndReason.MAX_DURATION:
      return t('The browser closed after reaching its maximum duration');
    case BrowserSessionEndReason.CRASHED:
      return t('The browser stopped unexpectedly');
    case BrowserSessionEndReason.RESTARTED_AFTER_TAKE_OVER:
      return t(
        'The browser restarted after you handed it back, so its page and logins are gone',
      );
    case BrowserSessionEndReason.UNKNOWN:
      return t('The browser session ended');
  }
}
