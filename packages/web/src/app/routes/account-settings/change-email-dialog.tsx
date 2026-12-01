import { ErrorCode, isNil } from '@activepieces/core-utils';
import {
  EmailChangeAddressRefusal,
  EmailChangeAddressRefusalReason,
  EmailChangeBlockedPlatform,
  EmailChangeBlockedReason,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Bell,
  Check,
  Circle,
  CircleX,
  Loader2,
  Lock,
  LogOut,
  Mail,
  X,
} from 'lucide-react';
import { ReactNode, useEffect, useState } from 'react';
import { Trans } from 'react-i18next';
import { useDebounce } from 'use-debounce';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import { Label } from '@/components/ui/label';
import {
  emailChangeHooks,
  emailChangeMutations,
} from '@/hooks/email-change-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { emailChangeUtils } from './email-change-utils';

export function ChangeEmailDialog({
  open,
  onOpenChange,
}: ChangeEmailDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md"
        data-testid="change-email-dialog"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        {open && <ChangeEmailFlow onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ChangeEmailFlow({ onClose }: { onClose: () => void }) {
  const eligibility = emailChangeHooks.useCheck({ enabled: true });
  const [step, setStep] = useState<Step>({ name: 'email', email: '' });
  const [blockedOverride, setBlockedOverride] = useState<
    EmailChangeBlockedPlatform[] | null
  >(null);

  if (step.name === 'done') {
    return (
      <>
        <div className="flex size-10 items-center justify-center rounded-full bg-success-3 text-success-11">
          <Check className="size-5" />
        </div>
        <ChangeEmailHeader
          title={t('Email changed')}
          description={
            <Trans
              i18nKey="Sign in with <b>{email}</b> from now on."
              values={{ email: step.email }}
              components={EMPHASIS}
            />
          }
        />
        <DialogFooter>
          <Button onClick={onClose}>{t('Done')}</Button>
        </DialogFooter>
      </>
    );
  }

  const blockedBy = blockedOverride ?? eligibility.data?.blockedBy ?? [];
  if (blockedBy.length > 0) {
    return <BlockedStep blockedBy={blockedBy} onClose={onClose} />;
  }

  if (eligibility.isLoadingError) {
    return (
      <CheckFailedStep
        retrying={eligibility.isFetching}
        onRetry={() => eligibility.refetch()}
        onClose={onClose}
      />
    );
  }

  if (step.name === 'code') {
    return (
      <CodeStep
        email={step.email}
        onBack={() => setStep({ name: 'email', email: step.email })}
        onBlocked={setBlockedOverride}
        onDone={() => setStep({ name: 'done', email: step.email })}
      />
    );
  }

  return (
    <EmailStep
      initialEmail={step.email}
      checkingAccount={eligibility.isPending}
      onClose={onClose}
      onBlocked={setBlockedOverride}
      onCodeSent={(email) => setStep({ name: 'code', email })}
    />
  );
}

function EmailStep({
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

  const checking =
    normalizedEmail.length > 0 &&
    (debouncedEmail !== normalizedEmail || addressCheck.isFetching);
  const address = checking ? undefined : addressCheck.data;
  const refusal = requestCode.isError
    ? requestCodeRefusal(requestCode.error)
    : address?.refusal;
  const domainRefusal =
    refusal?.reason === EmailChangeAddressRefusalReason.DOMAIN_NOT_ALLOWED;
  const addressRefused =
    !checking &&
    ((!isNil(refusal) &&
      refusal.reason !== EmailChangeAddressRefusalReason.INVALID_FORMAT) ||
      api.isApError(requestCode.error, ErrorCode.EXISTING_USER));
  const errorText = requestCode.isError
    ? requestCodeErrorMessage(requestCode.error)
    : isNil(refusal)
    ? null
    : refusalMessage(refusal);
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
        onError: (error) => reportBlocked({ error, onBlocked }),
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
        {normalizedEmail.length > 0 && (
          <ul className="flex flex-col gap-1">
            {(checking || !errorText) && (
              <>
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
              </>
            )}
            {addressCheck.isError && !checking && (
              <li
                role="alert"
                className="flex items-center gap-2 text-sm text-danger-11"
              >
                <CircleX className="size-3.5 shrink-0" />
                {t("Couldn't check this address.")}
                <button
                  type="button"
                  className="font-medium underline-offset-2 hover:underline"
                  onClick={() => addressCheck.refetch()}
                >
                  {t('Try again')}
                </button>
              </li>
            )}
            {errorText && !checking && !domainRefusal && (
              <li
                role="alert"
                className="flex items-center gap-2 text-sm text-danger-11"
              >
                <CircleX className="size-3.5 shrink-0" />
                {errorText}
              </li>
            )}
          </ul>
        )}
      </div>
      {errorText && !checking && domainRefusal && (
        <Alert variant="destructive">
          <CircleX />
          <AlertDescription>{errorText}</AlertDescription>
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

function CodeStep({ email, onBack, onBlocked, onDone }: CodeStepProps) {
  const queryClient = useQueryClient();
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
        onSuccess: async (response) => {
          authenticationSession.saveResponse(response, false);
          await userHooks.invalidateCurrentUser(queryClient);
          onDone();
        },
        onError: (error) => reportBlocked({ error, onBlocked }),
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
        onError: (error) => reportBlocked({ error, onBlocked }),
      },
    );
  };

  const errorMessage = confirm.isError
    ? confirmErrorMessage(confirm.error)
    : requestCode.isError
    ? requestCodeErrorMessage(requestCode.error)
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
          <p role="alert" className="text-sm text-danger-11">
            {errorMessage}
          </p>
        )}
        <p className="text-sm text-gray-11">
          {t("Didn't get it?")}{' '}
          <button
            type="button"
            className="font-medium text-accent-11 underline-offset-2 hover:underline disabled:no-underline disabled:opacity-50"
            disabled={cooldown > 0 || requestCode.isPending}
            onClick={resend}
          >
            {cooldown > 0
              ? t('Resend in {seconds}s', { seconds: cooldown })
              : t('Resend')}
          </button>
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

function CheckFailedStep({ retrying, onRetry, onClose }: CheckFailedStepProps) {
  return (
    <div
      data-testid="change-email-check-failed"
      className="flex flex-col gap-4"
    >
      <CurrentEmailHeader />
      <Alert variant="destructive">
        <CircleX />
        <AlertDescription>
          {t("We couldn't check your account right now.")}
        </AlertDescription>
      </Alert>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t('Close')}
        </Button>
        <Button loading={retrying} onClick={onRetry}>
          {t('Try again')}
        </Button>
      </DialogFooter>
    </div>
  );
}

function BlockedStep({ blockedBy, onClose }: BlockedStepProps) {
  return (
    <div data-testid="change-email-blocked" className="flex flex-col gap-4">
      <CurrentEmailHeader />
      <Alert>
        <Lock />
        <AlertTitle>{t("Your email can't be changed here")}</AlertTitle>
        <AlertDescription className="text-gray-11">
          <p>
            {blockedBy.map((platform) => (
              <span key={platform.platformId}>
                {blockedReasonText(platform)}{' '}
              </span>
            ))}
            {t('Contact support to change your email.')}
          </p>
        </AlertDescription>
      </Alert>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t('Close')}
        </Button>
        <Button asChild>
          <a href={SUPPORT_MAIL_HREF}>{t('Contact support')}</a>
        </Button>
      </DialogFooter>
    </div>
  );
}

function CurrentEmailHeader() {
  const { data: user } = userHooks.useCurrentUser();
  return (
    <ChangeEmailHeader
      title={t('Change email')}
      description={
        <Trans
          i18nKey="Currently <b>{email}</b>"
          values={{ email: user?.email ?? '' }}
          components={EMPHASIS}
        />
      }
    />
  );
}

function ChangeEmailHeader({
  title,
  description,
}: {
  title: string;
  description?: ReactNode;
}) {
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      {description && <DialogDescription>{description}</DialogDescription>}
    </DialogHeader>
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

function reportBlocked({
  error,
  onBlocked,
}: {
  error: Error;
  onBlocked: (blockedBy: EmailChangeBlockedPlatform[]) => void;
}) {
  const blockedBy = emailChangeUtils.parseBlockedBy(error);
  if (
    api.isApError(error, ErrorCode.EMAIL_CHANGE_NOT_ALLOWED) &&
    !isNil(blockedBy)
  ) {
    onBlocked(blockedBy);
  }
}

function requestCodeRefusal(error: Error | null) {
  if (!api.isApError(error, ErrorCode.EMAIL_CHANGE_ADDRESS_NOT_ALLOWED)) {
    return undefined;
  }
  return emailChangeUtils.parseRefusalParams(error);
}

function requestCodeErrorMessage(error: Error | null): string | null {
  if (isNil(error)) {
    return null;
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_TOO_MANY_CODES)) {
    return emailChangeUtils.parseTooManyCodesLimit(error) === 'RESEND_COOLDOWN'
      ? t('Wait a minute before requesting another code.')
      : t('Too many codes were sent to this address. Try again in an hour.');
  }
  if (api.isApError(error, ErrorCode.EXISTING_USER)) {
    return t('This email is already in use.');
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_NOT_ALLOWED)) {
    return t("Your email can't be changed here.");
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_ADDRESS_NOT_ALLOWED)) {
    const refusal = emailChangeUtils.parseRefusalParams(error);
    return (
      (isNil(refusal) ? null : refusalMessage(refusal)) ??
      t("This address can't be used. Try a different one.")
    );
  }
  return t("Couldn't send the code. Try again.");
}

function confirmErrorMessage(error: Error | null): string | null {
  if (isNil(error)) {
    return null;
  }
  if (api.isApError(error, ErrorCode.INVALID_OTP)) {
    return t('That code is wrong or has expired.');
  }
  if (api.isApError(error, ErrorCode.EXISTING_USER)) {
    return t('This email is already in use.');
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_BUSY)) {
    return t('Another change is in progress. Try again in a moment.');
  }
  if (api.isApError(error, ErrorCode.EMAIL_CHANGE_NOT_ALLOWED)) {
    return t("Your email can't be changed here.");
  }
  return t("Couldn't change your email. Try again.");
}

function refusalMessage({
  reason,
  platformName,
  domainToAdd,
}: EmailChangeAddressRefusal): string | null {
  switch (reason) {
    case EmailChangeAddressRefusalReason.SAME_AS_CURRENT:
      return t("That's already your email.");
    case EmailChangeAddressRefusalReason.TAKEN:
      return t('This email is already in use.');
    case EmailChangeAddressRefusalReason.PLATFORM_WOULD_GOVERN:
      return t('{platformName} would manage your account with this email.', {
        platformName: platformName ?? '',
      });
    case EmailChangeAddressRefusalReason.DOMAIN_NOT_ALLOWED:
      return t(
        'Add {domain} to the allowed domains of {platformName} first, then come back to change your email.',
        { domain: domainToAdd ?? '', platformName: platformName ?? '' },
      );
    case EmailChangeAddressRefusalReason.UNDELIVERABLE_OR_THROWAWAY:
      return t("Throwaway address. Use one you'll keep.");
    case EmailChangeAddressRefusalReason.INVALID_FORMAT:
      return null;
  }
}

function blockedReasonText({
  platformName,
  reason,
}: EmailChangeBlockedPlatform): ReactNode {
  switch (reason) {
    case EmailChangeBlockedReason.MANAGED:
      return (
        <Trans
          i18nKey="<b>{platformName}</b> manages your account."
          values={{ platformName }}
          components={EMPHASIS}
        />
      );
    case EmailChangeBlockedReason.ENTERPRISE:
      return (
        <Trans
          i18nKey="You're in <b>{platformName}</b>, which is on Enterprise."
          values={{ platformName }}
          components={EMPHASIS}
        />
      );
    case EmailChangeBlockedReason.ENTERPRISE_TRIAL:
      return (
        <Trans
          i18nKey="You're in <b>{platformName}</b>, which is on the Enterprise Trial."
          values={{ platformName }}
          components={EMPHASIS}
        />
      );
    case EmailChangeBlockedReason.TEAM_NOT_OWNER:
      return (
        <Trans
          i18nKey="You're a member of <b>{platformName}</b>, a Team platform you don't own."
          values={{ platformName }}
          components={EMPHASIS}
        />
      );
  }
}

const CODE_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;
const EMPHASIS = { b: <span className="font-medium text-gray-12" /> };
const SUPPORT_MAIL_HREF = `mailto:support@activepieces.com?subject=${encodeURIComponent(
  'Change my account email',
)}`;

type CheckState = 'idle' | 'checking' | 'passed' | 'failed';

type Step =
  | { name: 'email'; email: string }
  | { name: 'code'; email: string }
  | { name: 'done'; email: string };

type ChangeEmailDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type EmailStepProps = {
  initialEmail: string;
  checkingAccount: boolean;
  onClose: () => void;
  onBlocked: (blockedBy: EmailChangeBlockedPlatform[]) => void;
  onCodeSent: (email: string) => void;
};

type CodeStepProps = {
  email: string;
  onBack: () => void;
  onBlocked: (blockedBy: EmailChangeBlockedPlatform[]) => void;
  onDone: () => void;
};

type BlockedStepProps = {
  blockedBy: EmailChangeBlockedPlatform[];
  onClose: () => void;
};

type CheckFailedStepProps = {
  retrying: boolean;
  onRetry: () => void;
  onClose: () => void;
};
