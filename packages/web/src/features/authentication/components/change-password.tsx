import { t } from 'i18next';
import { useState } from 'react';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';

import { authMutations } from '../hooks/auth-hooks';
import { captchaUtils } from '../utils/captcha-utils';
import { passwordRules } from '../utils/password-validation-utils';

import { AuthFormError, AuthHeader } from './auth-card';
import { TurnstileWidget } from './auth-landing/turnstile-widget';
import { useCaptcha } from './auth-landing/use-captcha';
import { PasswordInput } from './password-input';
import { PasswordRequirementsList } from './password-validator';

const ChangePasswordForm = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [serverError, setServerError] = useState<string | undefined>();
  const [expired, setExpired] = useState(false);
  const captcha = useCaptcha({ surface: 'password-reset' });
  const form = useForm<ChangePasswordValues>({
    defaultValues: {
      otp: searchParams.get('otpcode') ?? '',
      identityId: searchParams.get('identityId') ?? '',
      newPassword: '',
    },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });
  const password = form.watch('newPassword');

  const { mutate, isPending } = authMutations.useResetPassword({
    onSuccess: () => {
      toast.success(t('Password changed. Sign in with your new password.'));
      navigate('/sign-in');
    },
    onError: (error) => {
      if (captchaUtils.isRejection(error)) {
        setServerError(captchaUtils.rejectionMessage());
        return;
      }
      setExpired(true);
      setServerError(
        t('This reset link has expired. Ask for a new one to continue.'),
      );
    },
  });

  const onSubmit: SubmitHandler<ChangePasswordValues> = (data) => {
    setServerError(undefined);
    mutate({ ...data, captchaToken: captcha.take() });
  };

  return (
    <>
      <AuthHeader title={t('Set a new password')} />
      <Form {...form}>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
        >
          <FormField
            control={form.control}
            name="newPassword"
            rules={{ validate: passwordRules.validate }}
            render={({ field }) => (
              <FormItem className="flex flex-col gap-2 space-y-0">
                <FormLabel>{t('New password')}</FormLabel>
                <FormControl>
                  <PasswordInput
                    {...field}
                    autoFocus
                    autoComplete="new-password"
                    data-testid="reset-password-new-password"
                  />
                </FormControl>
                <FormMessage data-testid="reset-password-error" />
                <PasswordRequirementsList
                  password={password}
                  isSubmitted={form.formState.submitCount > 0}
                />
              </FormItem>
            )}
          />
          <AuthFormError message={serverError} />
          <TurnstileWidget {...captcha.widgetProps} />
          {expired ? (
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={() => navigate('/forget-password')}
            >
              {t('Get a new reset link')}
            </Button>
          ) : (
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={isPending}
              disabled={captcha.blocked}
              data-testid="reset-password-confirm"
            >
              {t('Change password')}
            </Button>
          )}
        </form>
      </Form>
    </>
  );
};

export { ChangePasswordForm };

type ChangePasswordValues = {
  otp: string;
  identityId: string;
  newPassword: string;
};
