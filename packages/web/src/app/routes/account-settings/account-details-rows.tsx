import { isNil } from '@activepieces/core-utils';
import { ApEdition, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { useRef, useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import { emailChangeHooks } from '@/hooks/email-change-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { userHooks } from '@/hooks/user-hooks';

import { AccountRow } from './account-row';
import { ChangeEmailDialog } from './change-email-dialog';
import { NameEditor } from './name-editor';

export function AccountDetailsRows() {
  const { data: user } = userHooks.useCurrentUser();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const [isChangingEmail, setIsChangingEmail] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const editNameButtonRef = useRef<HTMLButtonElement>(null);
  const changeEmailButtonRef = useRef<HTMLButtonElement>(null);

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ');

  const showChangeEmail = edition === ApEdition.CLOUD && !isNil(user);
  emailChangeHooks.useCheck({ enabled: showChangeEmail });

  const closeNameEditor = () => {
    setIsEditingName(false);
    requestAnimationFrame(() => editNameButtonRef.current?.focus());
  };

  return (
    <>
      {isEditingName && user ? (
        <div className="py-4" data-testid="account-name-row">
          <NameEditor
            firstName={user.firstName}
            lastName={user.lastName}
            onDone={closeNameEditor}
          />
        </div>
      ) : (
        <AccountRow
          settingId="profile.name"
          label={t('Name')}
          value={<TruncatedValue value={fullName} />}
          description={
            isNil(user?.externalId)
              ? undefined
              : t('Your name is managed by your identity provider.')
          }
          action={
            isNil(user?.externalId) && (
              <Button
                ref={editNameButtonRef}
                type="button"
                variant="outline"
                size="sm"
                aria-label={t('Edit name')}
                onClick={() => setIsEditingName(true)}
              >
                {t('Edit')}
              </Button>
            )
          }
        />
      )}
      <AccountRow
        settingId="profile.email"
        label={t('Email')}
        value={<TruncatedValue value={user?.email ?? ''} />}
        action={
          showChangeEmail && (
            <Button
              ref={changeEmailButtonRef}
              type="button"
              variant="outline"
              size="sm"
              aria-label={t('Change email')}
              data-testid="change-email-button"
              onClick={() => setIsChangingEmail(true)}
            >
              {t('Change')}
            </Button>
          )
        }
      />
      {showChangeEmail && (
        <ChangeEmailDialog
          open={isChangingEmail}
          onOpenChange={setIsChangingEmail}
          returnFocusRef={changeEmailButtonRef}
        />
      )}
    </>
  );
}

function TruncatedValue({ value }: { value: string }) {
  return (
    <TextWithTooltip tooltipMessage={value}>
      <p className="truncate">{value}</p>
    </TextWithTooltip>
  );
}
