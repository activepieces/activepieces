import { CreateOtpRequestBody, OtpType } from '@activepieces/shared';
import { t } from 'i18next';
import { toast } from 'sonner';

import { internalErrorToast } from '@/components/ui/sonner';

import { authMutations } from '../hooks/auth-hooks';
import { captchaUtils } from '../utils/captcha-utils';

import { AuthTextButton } from './auth-card';
import { TurnstileWidget } from './auth-landing/turnstile-widget';
import { useCaptcha } from './auth-landing/use-captcha';

const CheckEmailNote = ({ email, type }: CreateOtpRequestBody) => {
  const captcha = useCaptcha({ surface: 'email-resend' });
  const { mutate: resend, isPending } = authMutations.useSendOtpEmail({
    onSuccess: () => {
      toast.success(
        type === OtpType.EMAIL_VERIFICATION
          ? t('Verification email sent')
          : t('Reset link sent'),
      );
    },
    onError: (error) => {
      if (captchaUtils.isRejection(error)) {
        toast.error(captchaUtils.rejectionMessage());
        return;
      }
      internalErrorToast();
    },
  });
  return (
    <div
      className="flex flex-col gap-3 rounded-lg bg-gray-2 p-4 text-sm"
      role="status"
      data-testid="check-email-note"
    >
      <p className="text-gray-12 text-pretty">
        {type === OtpType.EMAIL_VERIFICATION
          ? t(
              'We sent a link to {email}. Open it to finish creating your account.',
              {
                email,
              },
            )
          : t('We sent a link to {email}. Open it to set a new password.', {
              email,
            })}
      </p>
      <p className="text-gray-11">
        {t("Didn't get it or did it expire?")}{' '}
        <AuthTextButton
          onClick={() => {
            if (captcha.blocked || isPending) {
              return;
            }
            resend({ email, type, captchaToken: captcha.take() });
          }}
        >
          {t('Send it again')}
        </AuthTextButton>
      </p>
      <TurnstileWidget {...captcha.widgetProps} />
    </div>
  );
};

CheckEmailNote.displayName = 'CheckEmailNote';
export { CheckEmailNote };
