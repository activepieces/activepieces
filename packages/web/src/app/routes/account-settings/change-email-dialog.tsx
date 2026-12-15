import { EmailChangeBlockedPlatform } from '@activepieces/shared';
import { t } from 'i18next';
import { Check, CircleX, Lock } from 'lucide-react';
import { RefObject, useState } from 'react';
import { Trans } from 'react-i18next';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { emailChangeHooks } from '@/hooks/email-change-hooks';
import { supportUtils } from '@/lib/support-utils';

import { CodeStep } from './change-email-code-step';
import { EmailStep } from './change-email-email-step';
import {
  ChangeEmailHeader,
  CurrentEmailHeader,
  EMPHASIS,
} from './change-email-header';
import { emailChangeErrors } from './email-change-errors';

export function ChangeEmailDialog({
  open,
  onOpenChange,
  returnFocusRef,
}: ChangeEmailDialogProps) {
  const confirming = emailChangeHooks.useIsConfirming();
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && confirming) {
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent
        className="max-w-md"
        data-testid="change-email-dialog"
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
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
                {emailChangeErrors.blockedReasonText(platform)}{' '}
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
          <a
            href={supportUtils.mailHref({
              subject: t('Change my account email'),
            })}
          >
            {t('Contact support')}
          </a>
        </Button>
      </DialogFooter>
    </div>
  );
}

type Step =
  | { name: 'email'; email: string }
  | { name: 'code'; email: string }
  | { name: 'done'; email: string };

type ChangeEmailDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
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
