import { ApiKeyResponseWithoutValue } from '@activepieces/shared';
import { t } from 'i18next';
import { Key, MoreHorizontal, Plus, Trash } from 'lucide-react';

import { AdminEmpty, adminSurface } from '@/app/components/admin';
import { SettingsPage, SettingsPageHeader } from '@/app/components/settings';
import { NewApiKeyDialog } from '@/app/routes/platform/security/api-keys/new-api-key-dialog';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SkeletonList } from '@/components/ui/skeleton';
import { apiKeyApi, apiKeyQueries } from '@/features/platform-admin';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { formatUtils } from '@/lib/format-utils';

import { sampleData } from '../../sample-data';

const ApiKeysPage = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data, isLoading, isLoadingError, refetch } =
    apiKeyQueries.useApiKeys();
  const isSample = !platform.plan.apiKeysEnabled;
  const keys: ApiKeyResponseWithoutValue[] = isSample
    ? sampleData.apiKeysPage().data
    : data?.data ?? [];
  const showLoading = isLoading && !isSample;

  return (
    <SettingsPage width="form">
      <SettingsPageHeader
        title={t('API keys')}
        description={t('Manage API keys to access Activepieces APIs.')}
        actions={
          <NewApiKeyDialog onCreate={() => refetch()}>
            <Button
              size="sm"
              className="h-8 gap-1.5 rounded-lg px-3"
              {...adminControl(AdminControl.API_KEYS_API_KEY_OPEN)}
            >
              <Plus className="size-4" />
              {t('New API key')}
            </Button>
          </NewApiKeyDialog>
        }
      />

      {showLoading && <SkeletonList numberOfItems={3} className="h-15" />}

      {isLoadingError && (
        <DataFetchErrorState
          entity={t('API keys')}
          onRetry={refetch}
          className={adminSurface.card}
        />
      )}

      {!showLoading && !isLoadingError && keys.length === 0 && (
        <AdminEmpty
          className="flex-none"
          icon={<Key />}
          title={t('No API keys yet. Create one to get started.')}
        />
      )}

      {!showLoading && keys.length > 0 && (
        <div className="flex flex-col overflow-hidden rounded-[10px] border border-gray-6 bg-panel [&>*+*]:border-t [&>*+*]:border-gray-5">
          {keys.map((apiKey) => (
            <div
              key={apiKey.id}
              className="group/row flex h-15 items-center gap-3 px-4 hover:bg-gray-3"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-gray-6 bg-panel text-gray-11">
                <Key className="size-4" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm leading-5 font-medium text-gray-12">
                  {apiKey.displayName}
                </span>
                <span className="truncate text-[13px] leading-[18px] text-gray-11">
                  sk-…{apiKey.truncatedValue}
                  {' · '}
                  {t('Created')}{' '}
                  {formatUtils.formatDateToAgo(new Date(apiKey.created))}
                  {' · '}
                  {apiKey.lastUsedAt
                    ? `${t('Last used')} ${formatUtils.formatDateToAgo(
                        new Date(apiKey.lastUsedAt)
                      )}`
                    : t('Never used')}
                </span>
              </div>
              <DropdownMenu modal={true}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="size-7 text-gray-9 group-hover/row:text-gray-12"
                    aria-label={t('Actions')}
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <ConfirmationDeleteDialog
                    errorTitle={t("Couldn't revoke API key")}
                    title={t('Revoke API Key')}
                    message={t(
                      'Revoking this API key will immediately break any integrations using it. This action cannot be undone.'
                    )}
                    entityName={apiKey.displayName}
                    buttonText={t('Revoke')}
                    pendingText={t('Revoking…')}
                    successVerb="revoked"
                    showToast
                    controlId={AdminControl.API_KEYS_API_KEY_REVOKE_CONFIRM}
                    mutationFn={async () => {
                      await apiKeyApi.delete(apiKey.id);
                      refetch();
                    }}
                  >
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={(e) => e.preventDefault()}
                      {...adminControl(
                        AdminControl.API_KEYS_API_KEY_REVOKE_OPEN
                      )}
                    >
                      <Trash className="size-4" />
                      {t('Revoke API Key')}
                    </DropdownMenuItem>
                  </ConfirmationDeleteDialog>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
        </div>
      )}
    </SettingsPage>
  );
};

ApiKeysPage.displayName = 'ApiKeysPage';
export { ApiKeysPage };
