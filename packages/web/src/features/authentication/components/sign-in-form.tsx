import { ErrorCode, isNil } from '@activepieces/core-utils';
import {
  OtpType,
  ApEdition,
  ApFlagId,
  AuthenticationResponse,
  SignInRequest,
  TelemetryEventName,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import { SubmitHandler, useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { authenticationApi } from '@/api/authentication-api';
import { useTelemetry } from '@/components/providers/telemetry-provider';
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
import { flagsHooks } from '@/hooks/flags-hooks';
import { acquisitionUtils } from '@/lib/acquisition-utils';
import { HttpError } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import {
  FROM_QUERY_PARAM,
  pendingRedirect,
  useRedirectAfterLogin,
} from '@/lib/navigation-utils';

import { authErrorUtils } from '../utils/auth-error-utils';

import { AuthFormError } from './auth-card';
import { TurnstileWidget } from './auth-landing/turnstile-widget';
import { useCaptcha } from './auth-landing/use-captcha';
import { CheckEmailNote } from './check-email-note';
import { PasswordInput } from './password-input';

const SignInForm = ({ onForgotPassword }: SignInFormProps) => {
  const [showCheckYourEmailNote, setShowCheckYourEmailNote] = useState(false);
  const form = useForm<SignInSchema>({
    resolver: zodResolver(SignInZodSchema),
    defaultValues: { email: '', password: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const { data: edition } = flagsHooks.useFlag(ApFlagId.EDITION);
  const redirectAfterLogin = useRedirectAfterLogin();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { capture } = useTelemetry();
  const captcha = useCaptcha({ surface: 'password-sign-in' });

  const { mutate, isPending } = useMutation<
    AuthenticationResponse,
    HttpError,
    SignInRequest
  >({
    mutationFn: authenticationApi.signIn,
    onSuccess: (data) => {
      authenticationSession.saveResponse(data, false);
      if (isNil(data.platformId)) {
        navigate('/create-platform');
        return;
      }
      redirectAfterLogin();
    },
    onError: (error) => {
      const errorCode = authErrorUtils.code(error);
      capture({
        name: TelemetryEventName.SIGN_IN_FAILED,
        payload: { errorCode: errorCode ?? 'UNKNOWN' },
      });
      if (errorCode === ErrorCode.EMAIL_IS_NOT_VERIFIED) {
        pendingRedirect.remember(searchParams.get(FROM_QUERY_PARAM));
        setShowCheckYourEmailNote(true);
        return;
      }
      form.setError('root.serverError', {
        message: authErrorUtils.message(error),
      });
    },
  });

  const onSubmit: SubmitHandler<SignInSchema> = (data) => {
    form.clearErrors('root.serverError');
    capture({
      name: TelemetryEventName.SIGN_IN_SUBMITTED,
      payload: { method: 'email' },
    });
    mutate({
      email: data.email.trim(),
      password: data.password,
      captchaToken: captcha.take(),
      attribution: acquisitionUtils.getAcquisitionParams(),
    });
  };

  const showForgotPassword = edition !== ApEdition.COMMUNITY;

  return (
    <>
      <Form {...form}>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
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
                    type="email"
                    inputMode="email"
                    autoComplete="username"
                    placeholder={t('name@work.com')}
                    data-testid="sign-in-email"
                    onChange={(event) => {
                      field.onChange(event);
                      setShowCheckYourEmailNote(false);
                    }}
                  />
                </FormControl>
                <div className="-mb-2 min-h-5">
                  <FormMessage />
                </div>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem className="flex flex-col gap-2 space-y-0">
                <div className="flex items-center justify-between gap-2">
                  <FormLabel>{t('Password')}</FormLabel>
                  {showForgotPassword &&
                    (onForgotPassword ? (
                      <button
                        type="button"
                        onClick={onForgotPassword}
                        className={forgotClass}
                      >
                        {t('Forgot your password?')}
                      </button>
                    ) : (
                      <Link to="/forget-password" className={forgotClass}>
                        {t('Forgot your password?')}
                      </Link>
                    ))}
                </div>
                <FormControl>
                  <PasswordInput
                    {...field}
                    autoComplete="current-password"
                    data-testid="sign-in-password"
                  />
                </FormControl>
                <div className="-mb-2 min-h-5">
                  <FormMessage />
                </div>
              </FormItem>
            )}
          />
          <AuthFormError
            message={form.formState.errors.root?.serverError?.message}
            testId="sign-in-error"
          />
          <TurnstileWidget {...captcha.widgetProps} />
          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={isPending}
            disabled={captcha.blocked}
            data-testid="sign-in-button"
          >
            {t('Sign in')}
          </Button>
        </form>
      </Form>
      {showCheckYourEmailNote && (
        <div className="mt-4">
          <CheckEmailNote
            email={form.getValues().email.trim()}
            type={OtpType.EMAIL_VERIFICATION}
          />
        </div>
      )}
    </>
  );
};

SignInForm.displayName = 'SignIn';

export { SignInForm };

const forgotClass =
  'rounded-sm text-sm text-gray-11 outline-none transition-colors duration-(--dur-micro) hover:text-gray-12 hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9';

const SignInZodSchema = z.object({
  email: z
    .string()
    .trim()
    .regex(
      formatUtils.emailRegex,
      'Enter an email address like name@work.com.',
    ),
  password: z.string().min(1, 'Enter your password.'),
});

type SignInSchema = z.infer<typeof SignInZodSchema>;

type SignInFormProps = {
  onForgotPassword?: () => void;
};
