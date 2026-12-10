import { ErrorCode, isNil } from '@activepieces/core-utils';
import { InvitationStatus, UserInvitationPreview } from '@activepieces/shared';
import { t } from 'i18next';
import { Link2OffIcon, Mail, Users } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { LogoPlate } from '@/components/custom/logo-plate';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import { internalErrorToast } from '@/components/ui/sonner';
import {
  AuthCard,
  AuthLogo,
} from '@/features/authentication/components/auth-card';
import { TurnstileWidget } from '@/features/authentication/components/auth-landing/turnstile-widget';
import { useCaptcha } from '@/features/authentication/components/auth-landing/use-captcha';
import { captchaUtils } from '@/features/authentication/utils/captcha-utils';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

import {
  userInvitationMutations,
  userInvitationsHooks,
} from '../hooks/user-invitations-hooks';

const AcceptInvitation = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const captcha = useCaptcha({ surface: 'invitation-accept' });
  const {
    data: invitation,
    isLoading,
    error,
    refetch,
  } = userInvitationsHooks.useInvitationPreview(token);
  const { mutate, isPending } = userInvitationMutations.useAcceptInvitation({
    onSuccess: (registered) => {
      if (registered) {
        navigate('/sign-in');
        return;
      }
      navigate(`/sign-up?email=${encodeURIComponent(invitation?.email ?? '')}`);
    },
    onError: (acceptError) => {
      if (api.isApError(acceptError, ErrorCode.ENTITY_NOT_FOUND)) {
        refetch();
        return;
      }
      if (api.isError(acceptError) && captchaUtils.isRejection(acceptError)) {
        toast.error(captchaUtils.rejectionMessage());
        return;
      }
      internalErrorToast();
    },
  });

  if (isLoading) {
    return (
      <AuthCard>
        <AuthLogo />
        <LoadingSpinner className="size-5 stroke-gray-11" />
      </AuthCard>
    );
  }
  if (token.length === 0 || api.isApError(error, ErrorCode.ENTITY_NOT_FOUND)) {
    return (
      <AuthCard>
        <AuthLogo />
        <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-gray-3 text-gray-11">
          <Link2OffIcon className="size-5" aria-hidden />
        </div>
        <h1
          className="text-2xl font-semibold tracking-tight text-gray-12"
          data-testid="invitation-dead-link"
        >
          {t('This invitation is no longer valid')}
        </h1>
        <p className="mt-2 mb-6 text-sm text-gray-11">
          {t(
            'It may have expired or been replaced. If you already joined, sign in. Otherwise ask your admin for a new invitation.',
          )}
        </p>
        <Button
          size="lg"
          className="w-full"
          data-testid="invitation-dead-link-sign-in"
          onClick={() => navigate('/sign-in')}
        >
          {t('Sign in')}
        </Button>
      </AuthCard>
    );
  }
  if (!invitation) {
    return (
      <AuthCard>
        <AuthLogo />
        <DataFetchErrorState
          entity={t('invitation')}
          onRetry={() => refetch()}
        />
      </AuthCard>
    );
  }
  return (
    <AuthCard
      label={t('Join {platformName}', {
        platformName: invitation.platformName,
      })}
    >
      <PlatformLogo invitation={invitation} />
      <h1 className="text-2xl font-semibold tracking-tight text-gray-12 text-balance">
        {t('Join {platformName}', {
          platformName: invitation.platformName,
        })}
      </h1>
      <dl className="mt-4 mb-6 flex flex-col gap-2 text-sm">
        <div className="flex items-center gap-2 text-gray-11">
          <Mail className="size-4 shrink-0" aria-hidden />
          <dt className="sr-only">{t('Invited as')}</dt>
          <dd
            className="min-w-0 truncate text-gray-12"
            data-testid="invitation-invited-as"
            title={invitation.email}
          >
            {t('Invited as {email}', { email: invitation.email })}
          </dd>
        </div>
        <div className="flex items-center gap-2 text-gray-11">
          <Users className="size-4 shrink-0" aria-hidden />
          <dt className="sr-only">{t('Members')}</dt>
          <dd className="tabular-nums">
            {t('{count, plural, =1 {1 member} other {# members}}', {
              count: invitation.memberCount,
            })}
          </dd>
        </div>
      </dl>
      <div className="flex flex-col gap-3">
        <Button
          size="lg"
          className="w-full"
          data-testid="invitation-accept-button"
          loading={isPending}
          disabled={captcha.blocked}
          onClick={() => {
            mutate({
              invitationToken: token,
              captchaToken: captcha.take(),
            });
          }}
        >
          {invitation.status === InvitationStatus.ACCEPTED
            ? t('Continue')
            : t('Accept invitation')}
        </Button>
        <TurnstileWidget {...captcha.widgetProps} />
        <p className="text-xs text-gray-11">
          {t('Next, you sign in or create your account.')}
        </p>
      </div>
    </AuthCard>
  );
};
AcceptInvitation.displayName = 'AcceptInvitation';

function PlatformLogo({ invitation }: { invitation: UserInvitationPreview }) {
  return (
    <LogoPlate
      src={invitation.platformLogoUrl ?? undefined}
      alt={invitation.platformName}
      size="xl"
      border
      className={cn(
        'mb-6 rounded-xl',
        isNil(invitation.platformLogoUrl) && 'bg-accent-9',
      )}
      fallback={
        <span className="text-lg font-semibold text-on-accent">
          {invitation.platformName.charAt(0).toUpperCase()}
        </span>
      }
    />
  );
}

export { AcceptInvitation };
