import { CreateOtpRequestBody, OtpType } from '@activepieces/shared';
import { t } from 'i18next';
import { MailCheck } from 'lucide-react';
import { toast } from 'sonner';

import { internalErrorToast } from '@/components/ui/sonner';

import { authMutations } from '../hooks/auth-hooks';
import { captchaUtils } from '../utils/captcha-utils';

import { TurnstileWidget } from './auth-landing/turnstile-widget';
import { useCaptcha } from './auth-landing/use-captcha';

const CheckEmailNote = ({ email, type }: CreateOtpRequestBody) => {
  const captcha = useCaptcha({ surface: 'email-resend' });
  const { mutate: resendVerification } = authMutations.useSendOtpEmail({
    onSuccess: () => {
      toast.success(
        type === OtpType.EMAIL_VERIFICATION
          ? t('Verification email resent, if previous one expired.')
          : t('Password reset link resent, if previous one expired.'),
        {
          duration: 3000,
        },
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
    <div className="gap-2 w-full flex flex-col">
      <div className="gap-4 w-full flex flex-row items-center justify-center">
        <MailCheck className="w-16 h-16" />
        <span className="text-left w-fit">
          {type === OtpType.EMAIL_VERIFICATION
            ? t('We sent you a link to complete your registration to')
            : t('We sent you a link to reset your password to')}
          <strong>&nbsp;{email}</strong>.
        </span>
      </div>
      <div className="flex flex-row gap-1">
        {t("Didn't receive an email or it expired?")}
        <button
          type="button"
          disabled={captcha.blocked}
          className="cursor-pointer text-accent-11 underline disabled:opacity-50"
          onClick={() =>
            resendVerification({
              email,
              type,
              captchaToken: captcha.take(),
            })
          }
        >
          {t('Resend')}
        </button>
      </div>
      <TurnstileWidget {...captcha.widgetProps} />
    </div>
  );
};

CheckEmailNote.displayName = 'CheckEmailNote';
export { CheckEmailNote };
