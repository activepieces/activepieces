import { EmailChangeBlockedPlatform } from '@activepieces/shared';
import { t } from 'i18next';
import { Bell, LogOut, Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import { emailChangeMutations } from '@/hooks/email-change-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { ChangeEmailHeader, EMPHASIS } from './change-email-header';
import { emailChangeErrors } from './email-change-errors';

export function CodeStep({ email, onBack, onBlocked, onDone }: CodeStepProps) {
  const { data: user } = userHooks.useCurrentUser();
  const [code, setCode] = useState('');
  const requestCode = emailChangeMutations.useRequestCode();
  const confirm = emailChangeMutations.useConfirm();
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const projectId = authenticationSession.getProjectId();

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const submit = () => {
    if (code.length !== CODE_LENGTH || confirm.isPending) {
      return;
    }
    confirm.mutate(
      { email, code, projectId: projectId ?? undefined },
      {
        onSuccess: onDone,
        onError: (error) =>
          emailChangeErrors.reportBlocked({ error, onBlocked }),
      },
    );
  };

  const resend = () => {
    setCode('');
    confirm.reset();
    requestCode.mutate(
      { email },
      {
        onSuccess: () => setCooldown(RESEND_COOLDOWN_SECONDS),
        onError: (error) =>
          emailChangeErrors.reportBlocked({ error, onBlocked }),
      },
    );
  };

  const errorMessage = confirm.isError
    ? emailChangeErrors.confirmErrorMessage(confirm.error)
    : requestCode.isError
    ? emailChangeErrors.requestCodeErrorMessage(requestCode.error)
    : null;

  return (
    <form
      data-testid="change-email-step-code"
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <ChangeEmailHeader
        title={t('Check your inbox')}
        description={
          <Trans
            i18nKey="Code sent to <b>{email}</b>"
            values={{ email }}
            components={EMPHASIS}
          />
        }
      />
      <div className="flex flex-col gap-2">
        <InputOTP
          maxLength={CODE_LENGTH}
          value={code}
          autoFocus
          disabled={confirm.isPending}
          aria-label={t('Code')}
          aria-invalid={confirm.isError}
          aria-describedby={errorMessage ? ERROR_ID : undefined}
          data-testid="change-email-code"
          onChange={(value) => {
            setCode(value);
            if (confirm.isError) {
              confirm.reset();
            }
          }}
        >
          <InputOTPGroup>
            {Array.from({ length: CODE_LENGTH }).map((_, index) => (
              <InputOTPSlot key={index} index={index} />
            ))}
          </InputOTPGroup>
        </InputOTP>
        {errorMessage && (
          <p id={ERROR_ID} role="alert" className="text-sm text-danger-11">
            {errorMessage}
          </p>
        )}
        <p className="text-sm text-gray-11">
          {t("Didn't get it?")}{' '}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 font-medium"
            disabled={cooldown > 0 || requestCode.isPending}
            onClick={resend}
          >
            {cooldown > 0
              ? t('Resend in {seconds}s', { seconds: cooldown })
              : t('Resend')}
          </Button>
        </p>
      </div>
      <div className="flex flex-col gap-2 rounded-lg bg-gray-2 p-3">
        <span className="text-sm font-medium text-gray-12">
          {t('Once you confirm')}
        </span>
        <ul className="flex flex-col gap-2 text-sm text-gray-11 [&_svg]:size-3.5 [&_svg]:shrink-0">
          <li className="flex items-center gap-2">
            <Mail />
            {t('You sign in with {email}', { email })}
          </li>
          <li className="flex items-center gap-2">
            <LogOut />
            {t('Other devices are signed out')}
          </li>
          <li className="flex items-center gap-2">
            <Bell />
            {t('We email {email} about the change', {
              email: user?.email ?? '',
            })}
          </li>
        </ul>
      </div>
      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          disabled={confirm.isPending}
          onClick={onBack}
        >
          {t('Back')}
        </Button>
        <Button
          type="submit"
          loading={confirm.isPending}
          disabled={code.length !== CODE_LENGTH}
        >
          {t('Change email')}
        </Button>
      </DialogFooter>
    </form>
  );
}

const CODE_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;
const ERROR_ID = 'change-email-code-error';

type CodeStepProps = {
  email: string;
  onBack: () => void;
  onBlocked: (blockedBy: EmailChangeBlockedPlatform[]) => void;
  onDone: () => void;
};
