import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useEffect } from 'react';

import { authenticationSession } from '@/lib/authentication-session';
import { useRedirectAfterLogin } from '@/lib/navigation-utils';

import { AuthCard, AuthLogo } from '../auth-card';

import { AuthDrawerBody, AuthMode } from './auth-drawer-body';

export function AuthLanding({ initialMode }: AuthLandingProps) {
  const redirectAfterLogin = useRedirectAfterLogin();
  const signedIn =
    !isNil(authenticationSession.getToken()) &&
    !authenticationSession.isOnboarding();

  useEffect(() => {
    if (signedIn) {
      redirectAfterLogin();
    }
  }, [signedIn, redirectAfterLogin]);

  if (signedIn) {
    return null;
  }

  return (
    <AuthCard label={t('Sign in or create your account')}>
      <AuthLogo />
      <AuthDrawerBody initialMode={initialMode} />
    </AuthCard>
  );
}

type AuthLandingProps = {
  initialMode: AuthMode;
};
