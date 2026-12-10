import { SigningKey } from '@activepieces/shared';
import { t } from 'i18next';
import { Key, Trash } from 'lucide-react';
import { useState } from 'react';

import { AdminEmpty, AdminRowMenu, SettingsRow } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import { SkeletonList } from '@/components/ui/skeleton';
import { NewSigningKeyDialog, signingKeyApi } from '@/features/platform-admin';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { formatUtils } from '@/lib/format-utils';

import { StepShell } from '../stepper';

export const SigningKeysStep = ({
  signingKeys,
  isLoading,
  isError,
  refetch,
}: {
  signingKeys: SigningKey[];
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}) => {
  return (
    <StepShell
      title={t('Add signing keys')}
      description={t(
        "Generate a key to sign each embed session. We'll use the public half to verify your users at runtime.",
      )}
      actions={
        <NewSigningKeyDialog onCreate={refetch}>
          <Button
            {...adminControl(AdminControl.EMBEDDING_SIGNING_KEY_NEW_OPEN)}
            data-testid="embedding-signing-key-new"
          >
            {t('Create signing key')}
          </Button>
        </NewSigningKeyDialog>
      }
      flush
    >
      <SigningKeysList
        signingKeys={signingKeys}
        isLoading={isLoading}
        isError={isError}
        refetch={refetch}
      />
    </StepShell>
  );
};

const SigningKeysList = ({
  signingKeys,
  isLoading,
  isError,
  refetch,
}: {
  signingKeys: SigningKey[];
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}) => {
  const [deleting, setDeleting] = useState<SigningKey | null>(null);
  if (isLoading) {
    return (
      <div className="p-5">
        <SkeletonList numberOfItems={3} className="w-full h-[72px]" />
      </div>
    );
  }

  if (isError) {
    return <DataFetchErrorState entity={t('signing keys')} onRetry={refetch} />;
  }

  if (signingKeys.length === 0) {
    return (
      <AdminEmpty
        framed={false}
        icon={<Key />}
        title={t('No signing keys yet')}
      />
    );
  }

  return (
    <>
      {signingKeys.map((signingKey) => (
        <SettingsRow
          key={signingKey.id}
          icon={<Key />}
          title={signingKey.displayName}
          description={
            <div className="flex flex-col text-xs">
              <span>
                {t('Created')}{' '}
                {formatUtils.formatDateToAgo(new Date(signingKey.created))}
              </span>
              <span>kid: {signingKey.id}</span>
            </div>
          }
        >
          <AdminRowMenu
            testId="embedding-signing-key-actions"
            items={[
              {
                label: t('Delete signing key'),
                icon: Trash,
                destructive: true,
                onSelect: () => setDeleting(signingKey),
                controlId: AdminControl.EMBEDDING_SIGNING_KEY_DELETE_OPEN,
              },
            ]}
          />
        </SettingsRow>
      ))}
      <ConfirmationDeleteDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        errorTitle={t("Couldn't delete signing key")}
        title={t('Delete signing key?')}
        itemName={deleting?.displayName ?? ''}
        message={t('Tokens signed with it will stop working.')}
        entityName={deleting?.displayName ?? ''}
        buttonText={t('Delete')}
        pendingText={t('Deleting…')}
        successVerb="deleted"
        showToast
        mutationFn={async () => {
          if (deleting) {
            await signingKeyApi.delete(deleting.id);
            refetch();
          }
        }}
        controlId={AdminControl.EMBEDDING_SIGNING_KEY_DELETE_CONFIRM}
      />
    </>
  );
};
