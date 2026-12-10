import { t } from 'i18next';

import {
  AuthCard,
  AuthLogo,
  ChangePasswordForm,
} from '@/features/authentication';

const ChangePasswordPage = () => {
  return (
    <AuthCard label={t('Set a new password')}>
      <AuthLogo />
      <ChangePasswordForm />
    </AuthCard>
  );
};

export { ChangePasswordPage };
