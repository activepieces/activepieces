import { ErrorCode, isNil } from '@activepieces/core-utils';
import {
  EmailChangeAddressRefusalReason,
  EmailChangeBlockedPlatform,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Check, Circle, CircleX, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDebounce } from 'use-debounce';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  emailChangeHooks,
  emailChangeMutations,
} from '@/hooks/email-change-hooks';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

import { CurrentEmailHeader } from './change-email-header';
import { emailChangeErrors } from './email-change-errors';

export function EmailStep({
  initialEmail,
  checkingAccount,
  onClose,
  onBlocked,
  onCodeSent,
}: EmailStepProps) {
  const [email, setEmail] = useState(initialEmail);
  const normalizedEmail = email.trim().toLowerCase();
  const [debouncedEmail] = useDebounce(normalizedEmail, 400);
  const addressCheck = emailChangeHooks.useCheckAddress({
    email: debouncedEmail,
    enabled: debouncedEmail.length > 0,
  });
  const requestCode = emailChangeMutations.useRequestCode();

  useEffect(() => {
    if (addressCheck.error) {
      emailChangeErrors.reportBlocked({ error: addressCheck.error, onBlocked });
    }
  }, [addressCheck.error, onBlocked]);

  const checking =
    normalizedEmail.length > 0 &&
    (debouncedEmail !== normalizedEmail || addressCheck.isFetching);
  const address = checking ? undefined : addressCheck.data;
  const refusal = requestCode.isError
    ? emailChangeErrors.requestCodeRefusal(requestCode.error)
    : address?.refusal;
  const domainRefusal =
    refusal?.reason === EmailChangeAddressRefusalReason.DOMAIN_NOT_ALLOWED;
  const addressRefused =
    !checking &&
    ((!isNil(refusal) &&
      refusal.reason !== EmailChangeAddressRefusalReason.INVALID_FORMAT) ||
      api.isApError(requestCode.error, ErrorCode.EXISTING_USER));
  const errorText = requestCode.isError
    ? emailChangeErrors.requestCodeErrorMessage(requestCode.error)
    : isNil(refusal)
    ? null
    : emailChangeErrors.refusalMessage(refusal);
  const canSend =
    !checking &&
    address?.valid === true &&
    address.available &&
    isNil(address.refusal);

  const submit = () => {
    if (!canSend || requestCode.isPending) {
      return;
    }
    requestCode.mutate(
      { email: normalizedEmail },
      {
        onSuccess: () => onCodeSent(normalizedEmail),
        onError: (error) =>
          emailChangeErrors.reportBlocked({ error, onBlocked }),
      },
    );
  };

  return (
    <form
      data-testid="change-email-step-email"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <CurrentEmailHeader />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="new-email">{t('New email')}</Label>
        <Input
          id="new-email"
          type="email"
          autoFocus
          autoComplete="email"
          value={email}
          disabled={checkingAccount || requestCode.isPending}
          aria-invalid={addressRefused}
          aria-describedby={errorText && !checking ? ERROR_ID : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            if (requestCode.isError) {
              requestCode.reset();
            }
          }}
        />
        {checkingAccount && (
          <p className="text-sm text-gray-11">{t('Checking your account…')}</p>
        )}
        {normalizedEmail.length > 0 && (checking || !errorText) && (
          <ul className="flex flex-col gap-1">
            <CheckRow
              label={t('Valid email')}
              state={checkState({ checking, passed: address?.valid })}
            />
            <CheckRow
              label={t('Not used by another account')}
              state={checkState({
                checking,
                passed: address?.valid ? address.available : undefined,
              })}
            />
          </ul>
        )}
        {normalizedEmail.length > 0 && addressCheck.isError && !checking && (
          <p
            role="alert"
            className="flex items-center gap-2 text-sm text-danger-11"
          >
            <CircleX className="size-3.5 shrink-0" />
            {t("Couldn't check this address.")}
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 font-medium"
              onClick={() => addressCheck.refetch()}
            >
              {t('Try again')}
            </Button>
          </p>
        )}
        {normalizedEmail.length > 0 &&
          errorText &&
          !checking &&
          !domainRefusal && (
            <p
              id={ERROR_ID}
              role="alert"
              className="flex items-center gap-2 text-sm text-danger-11"
            >
              <CircleX className="size-3.5 shrink-0" />
              {errorText}
            </p>
          )}
      </div>
      {errorText && !checking && domainRefusal && (
        <Alert variant="destructive">
          <CircleX />
          <AlertDescription id={ERROR_ID}>{errorText}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('Cancel')}
        </Button>
        <Button
          type="submit"
          disabled={!canSend}
          loading={requestCode.isPending}
        >
          {t('Send code')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function CheckRow({ label, state }: { label: string; state: CheckState }) {
  return (
    <li
      className={cn('flex items-center gap-2 text-sm', {
        'text-gray-11': state === 'idle' || state === 'checking',
        'text-success-11': state === 'passed',
        'text-danger-11': state === 'failed',
      })}
    >
      {state === 'checking' && <Loader2 className="size-3.5 animate-spin" />}
      {state === 'passed' && <Check className="size-3.5" />}
      {state === 'failed' && <X className="size-3.5" />}
      {state === 'idle' && <Circle className="size-3.5" />}
      {label}
    </li>
  );
}

function checkState({
  checking,
  passed,
}: {
  checking: boolean;
  passed: boolean | undefined;
}): CheckState {
  if (checking) {
    return 'checking';
  }
  if (isNil(passed)) {
    return 'idle';
  }
  return passed ? 'passed' : 'failed';
}

const ERROR_ID = 'change-email-address-error';

type CheckState = 'idle' | 'checking' | 'passed' | 'failed';

type EmailStepProps = {
  initialEmail: string;
  checkingAccount: boolean;
  onClose: () => void;
  onBlocked: (blockedBy: EmailChangeBlockedPlatform[]) => void;
  onCodeSent: (email: string) => void;
};
