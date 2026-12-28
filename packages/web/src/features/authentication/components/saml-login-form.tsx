import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { ArrowLeft } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import {
  Form,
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

import { TurnstileWidget } from './auth-landing/turnstile-widget';
import { useCaptcha } from './auth-landing/use-captcha';

const FormValues = z.object({
  email: z.string().regex(formatUtils.emailRegex, t('Email is invalid')),
});

type FormValues = z.infer<typeof FormValues>;

type SamlLoginFormProps = {
  onBack: () => void;
  // The auth card supplies its own back affordance, so it opts out of this
  // one rather than showing two.
  showBackButton?: boolean;
  defaultEmail?: string;
};

export const SamlLoginForm = ({
  onBack,
  showBackButton = true,
  defaultEmail = '',
}: SamlLoginFormProps) => {
  const startSamlLogin = useStartSamlLogin();
  const captcha = useCaptcha({ surface: 'saml-discover' });
  const form = useForm<FormValues>({
    resolver: zodResolver(FormValues),
    defaultValues: { email: defaultEmail },
    mode: 'onChange',
  });

  const { mutate, isPending } = useMutation({
    mutationFn: async (values: FormValues & { captchaToken?: string }) => {
      const domain = values.email.trim().toLowerCase().split('@')[1];
      const { platformId } = await samlSsoApi.discover({
        domain,
        captchaToken: values.captchaToken,
      });
      if (!platformId) {
        throw new Error(t('No SAML provider found for this domain'));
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
        error instanceof Error ? error.message : t('Sign-in failed');
      form.setError('root.serverError', { type: 'manual', message });
    },
  });

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((data) => {
          form.clearErrors('root.serverError');
          mutate({ ...data, captchaToken: captcha.take() });
        })}
      >
        <p className="text-sm text-gray-11">
          {t('Enter your email to be redirected to your SAML provider.')}
        </p>
        <FormField
          name="email"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-1.5">
              <FormLabel>{t('Email')}</FormLabel>
              <Input
                {...field}
                type="text"
                placeholder="jdoe@acme.com"
                autoFocus
                data-testid="saml-login-email"
              />
              <FormMessage />
            </FormItem>
          )}
        />
        {form.formState.errors.root?.serverError && (
          <FormMessage>
            {form.formState.errors.root.serverError.message}
          </FormMessage>
        )}
        <TurnstileWidget {...captcha.widgetProps} />
        <Button
          type="submit"
          loading={isPending}
          disabled={!form.formState.isValid || captcha.blocked}
        >
          {t('Continue')}
        </Button>
        {showBackButton && (
          <Button variant="ghost" type="button" onClick={onBack}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('Back to sign in')}
          </Button>
        )}
      </form>
    </Form>
  );
};
