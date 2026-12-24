import { isNil } from '@activepieces/core-utils';
import { ApEdition, ApFlagId } from '@activepieces/shared';
import { t } from 'i18next';
import { Building2, LifeBuoy, Mail, UserCog } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SignInRefusal } from '@/features/authentication/utils/sign-in-refusal';
import { flagsHooks } from '@/hooks/flags-hooks';
import { supportUtils } from '@/lib/support-utils';

import { ThirdPartyLogin } from '../third-party-logins';

import type { AuthMode } from './auth-drawer-body';
import { BackLink, DrawerShell, Heading } from './auth-drawer-shell';

export function RefusedStep({
  refusal,
  mode,
  onBack,
  onSso,
}: RefusedStepProps) {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { details, email } = refusal;
  const methods = details?.allowedMethods ?? [];
  const showAdminNote =
    !isNil(details) && methods.length === 0 && edition === ApEdition.CLOUD;
  const { title, message } = refusedCopy({ refusal, mode });
  return (
    <DrawerShell>
      <BackLink onClick={onBack} />
      <Heading
        title={title}
        subtitle={message}
        subtitleTestId="auth-refused-message"
      />
      <div className="flex flex-col gap-3">
        {!isNil(details) && !isNil(email) && (
          <Input
            value={email}
            readOnly
            tabIndex={-1}
            aria-label={t('Email')}
            className="cursor-default bg-gray-2 text-gray-11 focus-visible:ring-0"
            data-testid="auth-refused-email"
          />
        )}
        {methods.includes('GOOGLE') && (
          <ThirdPartyLogin isSignUp={false} onSamlClick={onSso} hideSaml />
        )}
        {methods.includes('SAML') && (
          <Button
            variant="outline"
            size="lg"
            className="w-full rounded-xl font-normal"
            onClick={onSso}
          >
            <Building2 className="mr-2 size-4" />
            {t('Continue with SSO')}
          </Button>
        )}
        {methods.includes('EMAIL') && (
          <Button
            variant="outline"
            size="lg"
            className="w-full rounded-xl font-normal"
            onClick={onBack}
          >
            <Mail className="mr-2 size-4" />
            {t('Continue with email')}
          </Button>
        )}
        {showAdminNote && (
          <>
            <Alert data-testid="auth-refused-admin-note">
              <UserCog />
              <AlertTitle>
                {t('Turned off every method by mistake?')}
              </AlertTitle>
              <AlertDescription className="text-gray-11">
                {t(
                  "If you're an admin, support can turn email sign-in back on.",
                )}
              </AlertDescription>
            </Alert>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="w-full rounded-xl font-normal"
            >
              <a
                href={supportUtils.mailHref({
                  subject: t('Restore sign-in for {platformName}', {
                    platformName: details.platformName,
                  }),
                })}
              >
                <LifeBuoy className="mr-2 size-4" />
                {t('Contact support')}
              </a>
            </Button>
          </>
        )}
      </div>
    </DrawerShell>
  );
}

function refusedCopy({ refusal, mode }: RefusedCopyParams): RefusedCopy {
  const { details, attempted } = refusal;
  if (isNil(details)) {
    return mode === 'signup'
      ? {
          title: t("You can't sign up this way"),
          message: t(
            "Your organization doesn't allow signing up this way. Go back and try another one.",
          ),
        }
      : {
          title: t("You can't sign in this way"),
          message: t(
            "Your organization doesn't allow this sign-in method. Go back and try another one.",
          ),
        };
  }
  const { platformName } = details;
  const count = details.allowedMethods.length;
  if (count === 0) {
    return {
      title: t('No sign-in method available'),
      message: t("{platformName} hasn't allowed any sign-in method.", {
        platformName,
      }),
    };
  }
  return {
    title: t('Sign in another way'),
    message: attemptedMessage({ attempted, platformName, count }),
  };
}

function attemptedMessage({
  attempted,
  platformName,
  count,
}: AttemptedMessageParams): string {
  switch (attempted) {
    case 'EMAIL':
      return t(
        "{platformName} doesn't allow signing in with email. {count, plural, =1 {Use the method below instead.} other {Use one of the methods below instead.}}",
        { platformName, count },
      );
    case 'GOOGLE':
      return t(
        "{platformName} doesn't allow signing in with Google. {count, plural, =1 {Use the method below instead.} other {Use one of the methods below instead.}}",
        { platformName, count },
      );
  }
}

type RefusedCopyParams = {
  refusal: SignInRefusal;
  mode: AuthMode;
};

type RefusedCopy = {
  title: string;
  message: string;
};

type AttemptedMessageParams = {
  attempted: SignInRefusal['attempted'];
  platformName: string;
  count: number;
};

type RefusedStepProps = {
  refusal: SignInRefusal;
  mode: AuthMode;
  onBack: () => void;
  onSso: () => void;
};
