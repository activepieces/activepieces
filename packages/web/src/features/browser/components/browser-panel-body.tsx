import { BrowserController, BrowserViewerMode } from '@activepieces/shared';
import { t } from 'i18next';
import { ReactNode } from 'react';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';

import {
  browserMutations,
  browserQueries,
  RunningBrowserSession,
} from '../hooks/browser-hooks';
import { browserUtils } from '../lib/browser-utils';

export function BrowserPanelBody({
  conversationId,
  status,
  helpRequested,
  takeOverAllowed,
  onDone,
  onHandBack,
  headerAction,
}: {
  conversationId: string;
  status: RunningBrowserSession;
  helpRequested: boolean;
  takeOverAllowed: boolean;
  onDone?: () => void;
  onHandBack?: () => void;
  headerAction?: ReactNode;
}) {
  const userInControl = status.controller === BrowserController.USER;
  const viewer = browserQueries.useViewer({
    conversationId,
    status,
    enabled: true,
  });
  const switchController = browserMutations.useSwitchController({
    conversationId,
  });
  const closeSession = browserMutations.useCloseSession({ conversationId });
  const actionError = switchController.error ?? closeSession.error;
  const previewUnavailable = !userInControl && !status.readOnlyPreview;
  const viewerUrl = viewer.data?.url;

  const handleDone = () => {
    switchController.mutate(
      { mode: BrowserViewerMode.READ_ONLY },
      { onSuccess: () => onDone?.() },
    );
  };

  const handleHandBack = () => {
    switchController.mutate(
      { mode: BrowserViewerMode.READ_ONLY },
      { onSuccess: () => onHandBack?.() },
    );
  };

  return (
    <>
      <div className="flex items-center gap-1 border-b px-4 py-2.5">
        <p className="flex-1 truncate text-sm font-medium text-gray-12">
          {t('Browser')}
        </p>
        {headerAction}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <p className="min-w-0 flex-1 text-sm text-gray-11">
          {userInControl
            ? t('You are controlling this browser')
            : t('The agent is using this browser')}
        </p>
        {userInControl ? (
          <>
            <Button
              size="sm"
              variant="outline"
              loading={switchController.isPending}
              onClick={handleHandBack}
            >
              {t('Hand back')}
            </Button>
            {helpRequested && onDone && (
              <Button
                size="sm"
                loading={switchController.isPending}
                onClick={handleDone}
              >
                {t('Done')}
              </Button>
            )}
          </>
        ) : (
          takeOverAllowed && (
            <Button
              size="sm"
              loading={switchController.isPending}
              onClick={() =>
                switchController.mutate({ mode: BrowserViewerMode.INTERACTIVE })
              }
            >
              {t('Take over')}
            </Button>
          )
        )}
        <Button
          size="sm"
          variant="outline"
          loading={closeSession.isPending}
          onClick={() => closeSession.mutate()}
        >
          {t('Close browser')}
        </Button>
      </div>
      {actionError && (
        <p className="px-4 pt-2 text-sm text-danger-11">
          {browserUtils.errorMessage({
            key: api.serverErrorMessage(actionError),
          })}
        </p>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        {previewUnavailable ? (
          <p className="p-4 text-sm text-gray-11">
            {t(
              'A live view is not available while the agent is working. Take over to see the browser.',
            )}
          </p>
        ) : viewer.isError ? (
          <DataFetchErrorState
            entity={t('the live view')}
            onRetry={() => viewer.refetch()}
          />
        ) : viewerUrl && !browserUtils.isSecureUrl({ url: viewerUrl }) ? (
          <p className="p-4 text-sm text-gray-11">
            {t(
              'This live view is not served over a secure connection, so it is not shown.',
            )}
          </p>
        ) : viewerUrl ? (
          <iframe
            key={viewerUrl}
            src={viewerUrl}
            title={t('Browser live view')}
            sandbox="allow-scripts allow-same-origin allow-forms"
            referrerPolicy="no-referrer"
            className="size-full flex-1 border-0"
          />
        ) : (
          <Skeleton className="m-4 h-64" />
        )}
      </div>
    </>
  );
}
