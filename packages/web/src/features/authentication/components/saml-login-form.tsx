import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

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
import { samlSsoApi } from '@/features/platform-admin';
import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';

import { useStartSamlLogin } from '../hooks/use-start-saml-login';
import { captchaUtils } from '../utils/captcha-utils';

import { AuthFormError } from './auth-card';
import { TurnstileWidget } from './auth-landing/turnstile-widget';
import { useCaptcha } from './auth-landing/use-captcha';

export const SamlLoginForm = () => {
  const startSamlLogin = useStartSamlLogin();
  const captcha = useCaptcha({ surface: 'saml-discover' });
  const form = useForm<FormValues>({
    resolver: zodResolver(FormValues),
    defaultValues: { email: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const { mutate, isPending } = useMutation({
    mutationFn: async (values: FormValues & { captchaToken?: string }) => {
      const domain = values.email.trim().toLowerCase().split('@')[1];
      const { platformId } = await samlSsoApi.discover({
        domain,
        captchaToken: values.captchaToken,
      });
      if (!platformId) {
        throw new Error(
          t(
            'No SSO is set up for this email domain. Check the address or use another sign-in method.',
          ),
        );
      }
      startSamlLogin({ platformId });
    },
    onError: (error) => {
      if (api.isError(error) && captchaUtils.isRejection(error)) {
        form.setError('root.serverError', {
          type: 'manual',
          message: captchaUtils.rejectionMessage(),
        });
        return;
      }
      const message =
        error instanceof Error && !api.isError(error)
          ? error.message
          : t("Couldn't complete that. Try again in a moment.");
      form.setError('root.serverError', { type: 'manual', message });
    },
  });

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={form.handleSubmit((data) => {
          form.clearErrors('root.serverError');
          mutate({ ...data, captchaToken: captcha.take() });
        })}
      >
        <FormField
          name="email"
          control={form.control}
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2 space-y-0">
              <FormLabel>{t('Work email')}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder={t('name@work.com')}
                  autoFocus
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
        >
          {t('Continue')}
        </Button>
      </form>
    </Form>
  );
};

const FormValues = z.object({
  email: z
    .string()
    .trim()
    .regex(
      formatUtils.emailRegex,
      'Enter an email address like name@work.com.',
    ),
});

type FormValues = z.infer<typeof FormValues>;
