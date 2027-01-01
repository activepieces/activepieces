import { BrowserViewerMode, isNil } from '@activepieces/shared';
import { t } from 'i18next';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { BrowserConnectDialog } from '@/features/browser/components/browser-connect-dialog';
import {
  browserMutations,
  browserQueries,
} from '@/features/browser/hooks/browser-hooks';
import { browserUtils } from '@/features/browser/lib/browser-utils';
import { useChatStoreContext } from '@/features/chat/lib/chat-store-context';
import { api } from '@/lib/api';

import { InteractiveCardShell } from './interactive-card-shell';

export function BrowserRequestUserCard({ reason }: { reason: string }) {
  const conversationId = useChatStoreContext((s) => s.conversationId);
  const showPanel = useChatStoreContext((s) => s.showBrowserPanel);
  const { mutate, isPending, error } = browserMutations.useSwitchController({
    conversationId: conversationId ?? '',
  });

  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-gray-1 p-3">
      <p className="text-sm font-semibold text-gray-12">
        {t('The agent needs you in the browser')}
      </p>
      {reason && <p className="text-sm text-gray-11">{reason}</p>}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          loading={isPending}
          disabled={conversationId === null}
          onClick={() =>
            mutate(
              { mode: BrowserViewerMode.INTERACTIVE },
              { onSuccess: showPanel },
            )
          }
        >
          {t('Take over')}
        </Button>
        {error && (
          <span className="text-sm text-danger-11">
            {browserUtils.errorMessage({ key: api.serverErrorMessage(error) })}
          </span>
        )}
      </div>
    </div>
  );
}

export function BrowserConnectCard({
  onResolve,
  onDismiss,
}: {
  onResolve: (payload: Record<string, unknown>) => void;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { data: userConnection } = browserQueries.useConnection({
    scope: 'user',
    enabled: true,
  });
  const alreadyConnected = !isNil(userConnection?.connection);

  return (
    <InteractiveCardShell onDismiss={onDismiss} title={t('Connect a browser')}>
      <p className="pb-3 text-sm text-gray-11">
        {alreadyConnected
          ? t(
              'A browser provider is connected. Continue to let the agent browse.',
            )
          : t(
              'The agent needs a browser to continue. Connect your browser provider account to let it browse.',
            )}
      </p>
      <div className="flex items-center gap-2">
        {alreadyConnected ? (
          <Button
            size="sm"
            type="button"
            onClick={() => onResolve({ connected: true })}
          >
            {t('Continue')}
          </Button>
        ) : (
          <Button size="sm" type="button" onClick={() => setOpen(true)}>
            {t('Connect')}
          </Button>
        )}
        <Button size="sm" variant="outline" type="button" onClick={onDismiss}>
          {t('Not now')}
        </Button>
      </div>
      <BrowserConnectDialog
        scope="user"
        open={open}
        onOpenChange={setOpen}
        onConnected={() => onResolve({ connected: true })}
      />
    </InteractiveCardShell>
  );
}
