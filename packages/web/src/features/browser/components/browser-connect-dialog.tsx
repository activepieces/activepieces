import { t } from 'i18next';
import { useState } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { flagsHooks } from '@/hooks/flags-hooks';

import { BrowserConnectionScopeKind } from '../api/browser-api';
import { browserQueries } from '../hooks/browser-hooks';

import {
  BrowserConnectForm,
  BrowserSettingsForm,
} from './browser-connection-forms';

export function BrowserConnectDialog({
  scope,
  open,
  onOpenChange,
  onConnected,
}: {
  scope: BrowserConnectionScopeKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnected?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <BrowserConnectBody
          key={open ? 'open' : 'closed'}
          scope={scope}
          open={open}
          onClose={() => onOpenChange(false)}
          onConnected={onConnected}
        />
      </DialogContent>
    </Dialog>
  );
}

function BrowserConnectBody({
  scope,
  open,
  onClose,
  onConnected,
}: {
  scope: BrowserConnectionScopeKind;
  open: boolean;
  onClose: () => void;
  onConnected?: () => void;
}) {
  const websiteName = flagsHooks.useWebsiteBranding().websiteName;
  const [replacing, setReplacing] = useState(false);
  const { data, isLoading, isError, refetch } = browserQueries.useConnection({
    scope,
    enabled: open,
  });

  const connection = data?.connection ?? null;
  const providers = data?.providers ?? [];

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('Browser')}</DialogTitle>
        <DialogDescription>
          {scope === 'platform'
            ? t(
                'Let {websiteName} agents use a cloud browser for everyone on this platform.',
                { websiteName },
              )
            : t(
                'Let {websiteName} use a cloud browser on your behalf. Connect your own account with a browser provider.',
                { websiteName },
              )}
        </DialogDescription>
      </DialogHeader>
      {isError ? (
        <DataFetchErrorState
          entity={t('browser settings')}
          onRetry={() => refetch()}
        />
      ) : isLoading || !data ? (
        <Skeleton className="h-40 w-full" />
      ) : connection && !replacing ? (
        <BrowserSettingsForm
          scope={scope}
          providers={providers}
          connection={connection}
          onDone={onClose}
          onReplaceKey={() => setReplacing(true)}
        />
      ) : (
        <BrowserConnectForm
          scope={scope}
          providers={providers}
          connection={connection}
          onDone={() => {
            onConnected?.();
            onClose();
          }}
          onCancel={connection ? () => setReplacing(false) : undefined}
        />
      )}
    </>
  );
}
