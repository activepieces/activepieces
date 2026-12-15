import { t } from 'i18next';

export const SamlDeletionWarning = ({ blocked }: { blocked: boolean }) => (
  <span className="flex flex-col gap-1">
    <span>
      {t('This turns single sign-on off and deletes its SAML setup.')}
    </span>
    {blocked && (
      <span>
        {t(
          "You can't do this while single sign-on is the only way to sign in. Turn on email or Google sign-in first.",
        )}
      </span>
    )}
  </span>
);

export const SamlOnlyMethodWarning = () => (
  <span>
    {t(
      "You can't do this while single sign-on is the only way to sign in. Turn on email or Google sign-in first.",
    )}
  </span>
);
