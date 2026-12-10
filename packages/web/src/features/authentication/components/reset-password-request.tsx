import { CreateOtpRequestBody, OtpType } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { ReactNode, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { authenticationApi } from '@/api/authentication-api';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { HttpError } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';

import { authErrorUtils } from '../utils/auth-error-utils';

import { AuthFormError, AuthHeader } from './auth-card';
import { TurnstileWidget } from './auth-landing/turnstile-widget';
import { useCaptcha } from './auth-landing/use-captcha';
import { CheckEmailNote } from './check-email-note';

export function ResetPasswordRequest({ back }: { back: ReactNode }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const captcha = useCaptcha({ surface: 'password-reset-request' });
  const form = useForm<EmailSchema>({
    resolver: zodResolver(EmailZodSchema),
    defaultValues: { email: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const { mutate, isPending } = useMutation<
    void,
    HttpError,
    CreateOtpRequestBody
  >({
    mutationFn: authenticationApi.sendOtpEmail,
    onSuccess: () => setSentTo(form.getValues().email.trim().toLowerCase()),
    onError: (error) => {
      form.setError('root.serverError', {
        message: authErrorUtils.message(error),
      });
    },
  });

  if (sentTo) {
    return (
      <>
        <AuthHeader back={back} title={t('Check your email')} />
        <CheckEmailNote email={sentTo} type={OtpType.PASSWORD_RESET} />
      </>
    );
  }

  return (
    <>
      <AuthHeader
        back={back}
        title={t('Reset your password')}
        description={t(
          "Enter your email. If it has an account, we'll send a link to set a new password.",
        )}
      />
      <Form {...form}>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={form.handleSubmit((data) => {
            form.clearErrors('root.serverError');
            mutate({
              email: data.email.trim().toLowerCase(),
              type: OtpType.PASSWORD_RESET,
              captchaToken: captcha.take(),
            });
          })}
        >
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem className="flex flex-col gap-2 space-y-0">
                <FormLabel>{t('Email')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    autoFocus
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder={t('name@work.com')}
                    data-testid="reset-password-email"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <AuthFormError
            message={form.formState.errors.root?.serverError?.message}
          />
          <TurnstileWidget {...captcha.widgetProps} />
          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={isPending}
            disabled={captcha.blocked}
            data-testid="reset-password-send"
          >
            {t('Send reset link')}
          </Button>
        </form>
      </Form>
    </>
  );
}

const EmailZodSchema = z.object({
  email: z
    .string()
    .trim()
    .regex(
      formatUtils.emailRegex,
      'Enter an email address like name@work.com.',
    ),
});

type EmailSchema = z.infer<typeof EmailZodSchema>;
