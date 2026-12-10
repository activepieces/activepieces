import { t } from 'i18next';

import {
  AuthBackLink,
  AuthCard,
  AuthLogo,
  ResetPasswordRequest,
} from '@/features/authentication';

const ResetPasswordPage = () => {
  return (
    <AuthCard label={t('Reset your password')}>
      <AuthLogo />
      <ResetPasswordRequest
        back={<AuthBackLink to="/sign-in" label={t('Back to sign in')} />}
      />
    </AuthCard>
  );
};

export { ResetPasswordPage };
