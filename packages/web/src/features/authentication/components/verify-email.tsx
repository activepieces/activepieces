import { TelemetryEventName } from '@activepieces/shared';
import { HttpStatusCode } from 'axios';
import { t } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';

import { LoadingSpinner } from '@/components/custom/spinner';
import { useTelemetry } from '@/components/providers/telemetry-provider';
import { Button } from '@/components/ui/button';
import { usePartnerStack } from '@/hooks/use-partner-stack';
import { api } from '@/lib/api';
import { pendingRedirect } from '@/lib/navigation-utils';

import { authMutations } from '../hooks/auth-hooks';

import { AuthCard, AuthHeader, AuthLogo } from './auth-card';

const REDIRECT_DELAY_MS = 5000;

const VerifyEmail = () => {
  const [state, setState] = useState<VerifyState>('verifying');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const otp = searchParams.get('otpcode');
  const identityId = searchParams.get('identityId');
  const hasMutated = useRef(false);
  const { reportSignup } = usePartnerStack();
  const { capture } = useTelemetry();
  const goToSignIn = () => navigate(pendingRedirect.takeSignInPath());

  const { mutate } = authMutations.useVerifyEmail({
    onSuccess: ({ email, firstName }) => {
      capture({
        name: TelemetryEventName.EMAIL_VERIFICATION_COMPLETED,
        payload: {},
      });
      reportSignup(email, firstName);
      setState('verified');
    },
    onError: (error) => {
      const expired =
        api.isError(error) && error.response?.status === HttpStatusCode.Gone;
      setState(expired ? 'expired' : 'failed');
    },
  });

  useEffect(() => {
    if (otp && identityId && !hasMutated.current) {
      mutate({ otp, identityId });
      hasMutated.current = true;
    }
  }, [otp, identityId, mutate]);

  useEffect(() => {
    if (state === 'verifying') {
      return;
    }
    const timer = setTimeout(
      () => navigate(pendingRedirect.takeSignInPath()),
      REDIRECT_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [state, navigate]);

  if (!otp || !identityId) {
    return <Navigate to="/sign-in" replace />;
  }

  const copy = verifyCopy(state);

  return (
    <AuthCard label={copy.title}>
      <AuthLogo />
      <div role="status" aria-live="polite">
        <AuthHeader title={copy.title} description={copy.description} />
      </div>
      {state === 'verifying' ? (
        <LoadingSpinner className="size-5 stroke-gray-11" />
      ) : (
        <Button
          size="lg"
          className="w-full"
          onClick={goToSignIn}
          data-testid="verify-email-sign-in"
        >
          {t('Go to sign in')}
        </Button>
      )}
    </AuthCard>
  );
};
VerifyEmail.displayName = 'VerifyEmail';

export { VerifyEmail };

function verifyCopy(state: VerifyState): {
  title: string;
  description: string;
} {
  switch (state) {
    case 'verifying':
      return {
        title: t('Verifying your email…'),
        description: '',
      };
    case 'verified':
      return {
        title: t('Email verified'),
        description: t('Taking you to sign in…'),
      };
    case 'expired':
      return {
        title: t('This link has expired'),
        description: t(
          'Sign in to get a new verification email. Taking you to sign in…',
        ),
      };
    case 'failed':
      return {
        title: t("Couldn't verify your email"),
        description: t(
          'Sign in to try again or get a new verification email. Taking you to sign in…',
        ),
      };
  }
}

type VerifyState = 'verifying' | 'verified' | 'expired' | 'failed';
