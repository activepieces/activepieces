import { isNil } from '@activepieces/core-utils';
import {
  EmailDomainWithUsage,
  PlatformWithoutSensitiveData,
  SsoProviderStatus,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowUpRight, Lock, LockKeyhole, MailIcon } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import {
  adminDocs,
  adminLayout,
  AdminSection,
  SettingsPanel,
  SettingsRow,
  StatusDot,
} from '@/app/components/admin';
import { signInPeopleCopy } from '@/app/routes/platform/security/sso/sign-in-people-copy';
import { ssoPaths } from '@/app/routes/platform/security/sso/sso-paths';
import { useSignInMethods } from '@/app/routes/platform/security/sso/use-sign-in-methods';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  emailDomainQueries,
  ssoMutations,
  ssoProviderMutations,
  ssoProviderQueries,
} from '@/features/platform-admin';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { SignInMethodStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import GoogleIcon from '../../../../../assets/img/custom/auth/google-icon.svg';

export const SignInMethodsSection = ({
  platform,
  refetch,
}: SignInMethodsSectionProps) => {
  const { data: samlProvider } = ssoProviderQueries.useSamlProvider();
  const planIncludesSso = platform.plan.ssoEnabled;
  const samlLiveOnPlatform = !isNil(platform.federatedAuthProviders?.saml);
  const providerLoaded = planIncludesSso && samlProvider !== undefined;
  const samlSetUp = providerLoaded ? !isNil(samlProvider) : samlLiveOnPlatform;
  const samlOn = providerLoaded
    ? samlProvider?.status === SsoProviderStatus.ENABLED
    : samlLiveOnPlatform;
  const samlActionLabel = samlSetUp ? t('Manage') : t('Set up');
  const [samlChange, setSamlChange] = useState(CLOSED_CHANGE);
  const [googleChange, setGoogleChange] = useState(CLOSED_CHANGE);
  const [emailChange, setEmailChange] = useState(CLOSED_CHANGE);
  const {
    selfHosted,
    cloud,
    locked,
    verifiedDomains,
    working,
    isOnlyWorkingMethod,
  } = useSignInMethods(platform);
  const googleIconOn = !locked && platform.googleAuthEnabled;
  const googleNotSetUp =
    selfHosted && platform.googleAuthEnabled && !working.google;
  const emailIsLastMethod = isOnlyWorkingMethod('email');
  const googleIsLastMethod = isOnlyWorkingMethod('google');
  const samlIsLastMethod = isOnlyWorkingMethod('saml');
  const { data: emailDomains, refetch: refetchEmailDomains } =
    emailDomainQueries.useEmailDomains();
  const samlNeedsVerifiedDomain = !samlOn && verifiedDomains.length === 0;

  const { mutateAsync: setSamlStatus, isPending: isSamlPending } =
    ssoProviderMutations.useSetSamlStatus({
      refetchPlatform: refetch,
      onSuccess: () => {
        toast.success(
          samlChange.enable
            ? t('Single sign-on turned on')
            : t('Single sign-on turned off'),
          { duration: 3000 },
        );
      },
      onError: () => {
        refetchEmailDomains().catch(() => undefined);
      },
    });

  const { mutateAsync: toggleGoogleAuth, isPending: isGoogleAuthPending } =
    ssoMutations.useUpdatePlatformSso({
      platformId: platform.id,
      refetch,
      onSuccess: () => {
        toast.success(
          googleChange.enable
            ? t('Google sign-in turned on')
            : t('Google sign-in turned off'),
          { duration: 3000 },
        );
      },
    });

  const { mutateAsync: toggleEmailAuth, isPending: isEmailAuthPending } =
    ssoMutations.useUpdatePlatformSso({
      platformId: platform.id,
      refetch,
      onSuccess: () => {
        toast.success(
          emailChange.enable
            ? t('Email sign-in turned on')
            : t('Email sign-in turned off'),
          { duration: 3000 },
        );
      },
    });

  return (
    <AdminSection
      title={t('Sign-in methods')}
      description={describeWhoItAppliesTo({ cloud, verifiedDomains })}
      aside={
        locked &&
        planIncludesSso && (
          <span className="flex items-center gap-1.5 text-sm text-gray-11">
            <Lock className="size-3.5" />
            {t('Verify your domain to unlock')}
          </span>
        )
      }
    >
      <SettingsPanel
        flush
        className={cn(locked && '**:data-[slot=settings-row]:opacity-50')}
      >
        <SettingsRow
          media={
            <MethodIcon on={!locked && samlOn}>
              <LockKeyhole />
            </MethodIcon>
          }
          title={
            <>
              {t('Single sign-on')}
              <Badge variant="outline">{t('SAML 2.0')}</Badge>
            </>
          }
          description={
            planIncludesSso &&
            samlSetUp &&
            samlNeedsVerifiedDomain &&
            t('Verify a domain to turn single sign-on on.')
          }
        >
          <div className="flex items-center gap-3">
            {locked && !samlSetUp ? (
              <Button size="sm" variant="outline" disabled>
                {samlActionLabel}
              </Button>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link
                  {...adminControl(AdminControl.SSO_SAML_OPEN)}
                  to={ssoPaths.samlSetup}
                >
                  {samlActionLabel}
                </Link>
              </Button>
            )}
            {samlSetUp && (
              <Switch
                {...adminControl(AdminControl.SSO_SAML_TOGGLE)}
                aria-label={t('Single sign-on')}
                checked={samlOn}
                onCheckedChange={(checked) =>
                  setSamlChange({ open: true, enable: checked })
                }
                disabled={
                  locked ||
                  !providerLoaded ||
                  isSamlPending ||
                  samlNeedsVerifiedDomain
                }
              />
            )}
          </div>
        </SettingsRow>

        <SettingsRow
          media={
            <MethodIcon on={googleIconOn}>
              <img
                className={cn('size-4', !googleIconOn && 'grayscale')}
                src={GoogleIcon}
                alt=""
              />
            </MethodIcon>
          }
          title={
            <>
              {t('Continue with Google')}
              <Badge variant="outline">{t('OAuth 2.0')}</Badge>
              {googleNotSetUp && (
                <StatusDot
                  status={SignInMethodStatus.NOT_SET_UP}
                  className="text-xs text-gray-11"
                >
                  {t('Not set up')}
                </StatusDot>
              )}
            </>
          }
          description={
            googleNotSetUp && (
              <>
                {t('Needs a Google OAuth client on this server.')}{' '}
                <GoogleSetupGuideLink />
              </>
            )
          }
        >
          <Switch
            {...adminControl(AdminControl.SSO_GOOGLE_TOGGLE)}
            aria-label={t('Continue with Google')}
            checked={platform.googleAuthEnabled}
            onCheckedChange={(checked) =>
              setGoogleChange({ open: true, enable: checked })
            }
            disabled={locked || isGoogleAuthPending}
          />
        </SettingsRow>

        <SettingsRow
          media={
            <MethodIcon on={!locked && platform.emailAuthEnabled}>
              <MailIcon />
            </MethodIcon>
          }
          title={t('Email and password')}
        >
          <Switch
            {...adminControl(AdminControl.SSO_EMAIL_LOGIN_TOGGLE)}
            aria-label={t('Email and password')}
            checked={platform.emailAuthEnabled}
            onCheckedChange={(checked) =>
              setEmailChange({ open: true, enable: checked })
            }
            disabled={locked || isEmailAuthPending}
          />
        </SettingsRow>
      </SettingsPanel>

      <ConfirmationDeleteDialog
        errorTitle={
          samlChange.enable
            ? t("Couldn't turn on single sign-on")
            : t("Couldn't turn off single sign-on")
        }
        open={samlChange.open}
        onOpenChange={(open) =>
          !open && setSamlChange((change) => ({ ...change, open: false }))
        }
        title={
          samlChange.enable
            ? t('Turn on single sign-on?')
            : t('Turn off single sign-on?')
        }
        message={describeSamlChange({
          turningOn: samlChange.enable,
          emailDomains: emailDomains ?? [],
        })}
        buttonText={samlChange.enable ? t('Turn on') : t('Turn off')}
        pendingText={samlChange.enable ? t('Turning on…') : t('Turning off…')}
        confirmVariant={samlChange.enable ? 'default' : 'destructive'}
        warning={
          !samlChange.enable && samlIsLastMethod ? (
            <LastMethodWarning />
          ) : undefined
        }
        confirmDisabled={!samlChange.enable && samlIsLastMethod}
        controlId={AdminControl.SSO_SAML_TOGGLE_CONFIRM}
        contentClassName={adminLayout.dialog.md}
        keepOpenOnOutsideClick
        mutationFn={async () => {
          if (samlChange.open && !isNil(samlProvider)) {
            await setSamlStatus({
              id: samlProvider.id,
              status: samlChange.enable
                ? SsoProviderStatus.ENABLED
                : SsoProviderStatus.DISABLED,
            });
          }
        }}
      />

      <ConfirmationDeleteDialog
        errorTitle={
          googleChange.enable
            ? t("Couldn't turn on Google sign-in")
            : t("Couldn't turn off Google sign-in")
        }
        open={googleChange.open}
        onOpenChange={(open) =>
          !open && setGoogleChange((change) => ({ ...change, open: false }))
        }
        title={
          googleChange.enable
            ? t('Turn on Google sign-in?')
            : t('Turn off Google sign-in?')
        }
        message={
          googleChange.enable ? (
            <>
              {signInPeopleCopy.googleChange({
                turningOn: true,
                emailDomains: emailDomains ?? [],
                scopedToDomains: cloud,
              })}
              {selfHosted && (
                <>
                  {' '}
                  {t(
                    'On a self-hosted server it also needs a Google OAuth client.',
                  )}{' '}
                  <GoogleSetupGuideLink />
                </>
              )}
            </>
          ) : (
            signInPeopleCopy.googleChange({
              turningOn: false,
              emailDomains: emailDomains ?? [],
              scopedToDomains: cloud,
            })
          )
        }
        buttonText={googleChange.enable ? t('Turn on') : t('Turn off')}
        pendingText={googleChange.enable ? t('Turning on…') : t('Turning off…')}
        confirmVariant={googleChange.enable ? 'default' : 'destructive'}
        warning={
          !googleChange.enable && googleIsLastMethod ? (
            <LastMethodWarning />
          ) : undefined
        }
        confirmDisabled={!googleChange.enable && googleIsLastMethod}
        controlId={AdminControl.SSO_GOOGLE_TOGGLE_CONFIRM}
        contentClassName={adminLayout.dialog.md}
        keepOpenOnOutsideClick
        mutationFn={() =>
          toggleGoogleAuth({ googleAuthEnabled: googleChange.enable })
        }
      />

      <ConfirmationDeleteDialog
        errorTitle={
          emailChange.enable
            ? t("Couldn't turn on email sign-in")
            : t("Couldn't turn off email sign-in")
        }
        open={emailChange.open}
        onOpenChange={(open) =>
          !open && setEmailChange((change) => ({ ...change, open: false }))
        }
        title={
          emailChange.enable
            ? t('Turn on email sign-in?')
            : t('Turn off email sign-in?')
        }
        message={signInPeopleCopy.emailChange({
          turningOn: emailChange.enable,
          emailDomains: emailDomains ?? [],
          scopedToDomains: cloud,
        })}
        buttonText={emailChange.enable ? t('Turn on') : t('Turn off')}
        pendingText={emailChange.enable ? t('Turning on…') : t('Turning off…')}
        confirmVariant={emailChange.enable ? 'default' : 'destructive'}
        warning={
          !emailChange.enable && emailIsLastMethod ? (
            <LastMethodWarning />
          ) : undefined
        }
        confirmDisabled={!emailChange.enable && emailIsLastMethod}
        controlId={AdminControl.SSO_EMAIL_LOGIN_TOGGLE_CONFIRM}
        contentClassName={adminLayout.dialog.md}
        keepOpenOnOutsideClick
        mutationFn={() =>
          toggleEmailAuth({ emailAuthEnabled: emailChange.enable })
        }
      />
    </AdminSection>
  );
};

function describeWhoItAppliesTo({
  cloud,
  verifiedDomains,
}: DescribeWhoItAppliesToParams): string {
  if (!cloud) {
    return t('Applies to everyone who signs in.');
  }
  if (verifiedDomains.length > 0) {
    return t('Applies to people at {domain}. Guests can use any method.', {
      domain: verifiedDomains.join(', '),
    });
  }
  return t(
    'Applies to people with your company email. Guests can use any method.',
  );
}

function describeSamlChange({
  turningOn,
  emailDomains,
}: DescribeSamlChangeParams): string {
  if (turningOn) {
    return signInPeopleCopy.whoRegainsSso({ emailDomains });
  }
  return `${signInPeopleCopy.whoLosesSso({ emailDomains })} ${t(
    'The SAML setup is kept, so you can turn it back on.',
  )}`;
}

const CLOSED_CHANGE: MethodChange = { open: false, enable: false };

type MethodChange = { open: boolean; enable: boolean };

const LastMethodWarning = () =>
  t(
    "You can't turn this off while it's the only way to sign in. Turn on another sign-in method first.",
  );

const GoogleSetupGuideLink = () => (
  <a
    href={adminDocs.url('admin-guide/guides/sso#google')}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-0.5 font-medium text-accent-11 hover:underline"
  >
    {t('Setup guide')}
    <ArrowUpRight className="size-3.5" />
  </a>
);

const MethodIcon = ({ on, children }: { on: boolean; children: ReactNode }) => (
  <div
    className={cn(
      'flex size-9 items-center justify-center rounded-lg border bg-panel [&_svg]:size-4',
      on ? 'border-gray-7 text-gray-12' : 'text-gray-9 opacity-60',
    )}
  >
    {children}
  </div>
);

type DescribeWhoItAppliesToParams = {
  cloud: boolean;
  verifiedDomains: string[];
};

type DescribeSamlChangeParams = {
  turningOn: boolean;
  emailDomains: EmailDomainWithUsage[];
};

type SignInMethodsSectionProps = {
  platform: PlatformWithoutSensitiveData;
  refetch: () => Promise<void>;
};
