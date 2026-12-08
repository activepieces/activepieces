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
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { SubmitHandler, useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { authenticationApi } from '@/api/authentication-api';
import { useTelemetry } from '@/components/providers/telemetry-provider';
import { Button } from '@/components/ui/button';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { flagsHooks } from '@/hooks/flags-hooks';
import { acquisitionUtils } from '@/lib/acquisition-utils';
import { HttpError, api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import {
  FROM_QUERY_PARAM,
  pendingRedirect,
  useRedirectAfterLogin,
} from '@/lib/navigation-utils';

import { captchaUtils } from '../utils/captcha-utils';
import { SignInRefusal, signInRefusal } from '../utils/sign-in-refusal';

import { TurnstileWidget } from './auth-landing/turnstile-widget';
import { useCaptcha } from './auth-landing/use-captcha';
import { CheckEmailNote } from './check-email-note';

const SignInSchema = z.object({
  email: z.string().regex(formatUtils.emailRegex, t('Email is invalid')),
  password: z.string().min(1, t('Password is required')),
});

type SignInSchema = z.infer<typeof SignInSchema>;

const SignInForm = ({
  defaultEmail,
  onForgotPassword,
  onRefused,
}: SignInFormProps) => {
  const [showCheckYourEmailNote, setShowCheckYourEmailNote] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const form = useForm<SignInSchema>({
    resolver: zodResolver(SignInSchema),
    defaultValues: {
      email: defaultEmail,
      password: '',
    },
    mode: 'onChange',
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
      if (api.isError(error)) {
        const errorCode: ErrorCode | undefined = (
          error.response?.data as { code: ErrorCode }
        )?.code;
        capture({
          name: TelemetryEventName.SIGN_IN_FAILED,
          payload: { errorCode: errorCode ?? 'UNKNOWN' },
        });
        if (captchaUtils.isRejection(error)) {
          form.setError('root.serverError', {
            message: captchaUtils.rejectionMessage(),
          });
          return;
        }
        if (isNil(errorCode)) {
          form.setError('root.serverError', {
            message: t('Something went wrong, please try again later'),
          });
          return;
        }
        switch (errorCode) {
          case ErrorCode.INVALID_CREDENTIALS: {
            form.setError('root.serverError', {
              message: t('Invalid email or password'),
            });
            break;
          }
          case ErrorCode.USER_IS_INACTIVE: {
            form.setError('root.serverError', {
              message: t('User has been deactivated'),
            });
            break;
          }
          case ErrorCode.EMAIL_IS_NOT_VERIFIED: {
            pendingRedirect.remember(searchParams.get(FROM_QUERY_PARAM));
            setShowCheckYourEmailNote(true);
            break;
          }
          case ErrorCode.DOMAIN_NOT_ALLOWED: {
            form.setError('root.serverError', {
              message: t(`Email domain is disallowed`),
            });
            break;
          }
          case ErrorCode.EMAIL_AUTH_DISABLED: {
            form.setError('root.serverError', {
              message: t(`Email authentication has been disabled`),
            });
            break;
          }
          case ErrorCode.SIGN_IN_METHOD_NOT_ALLOWED: {
            const refusal = signInRefusal.fromError({
              error,
              attempted: 'EMAIL',
              email: form.getValues().email,
            });
            if (isNil(refusal)) {
              form.setError('root.serverError', {
                message: t(
                  "Your organization doesn't allow this sign-in method",
                ),
              });
              break;
            }
            onRefused(refusal);
            break;
          }
          case ErrorCode.USER_NOT_FOUND_ON_PLATFORM: {
            form.setError('root.serverError', {
              message: t(
                'Your account is not set up on this platform, please contact your administrator',
              ),
            });
            break;
          }
          default: {
            form.setError('root.serverError', {
              message: t('Something went wrong, please try again later'),
            });
          }
        }
      }
    },
  });

  const onSubmit: SubmitHandler<SignInRequest> = (data) => {
    form.setError('root.serverError', {
      message: undefined,
    });
    capture({
      name: TelemetryEventName.SIGN_IN_SUBMITTED,
      payload: { method: 'email' },
    });
    // On Cloud a password sign-up is only provisioned on this first sign-in
    // (after the verification email), so the stashed attribution rides along.
    mutate({
      ...data,
      captchaToken: captcha.take(),
      attribution: acquisitionUtils.getAcquisitionParams(),
    });
  };

  return (
    <>
      <Form {...form}>
        <form className="grid space-y-4">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem className="grid space-y-2">
                <Label htmlFor="email">{t('Email')}</Label>
                <Input
                  {...field}
                  required
                  id="email"
                  type="text"
                  placeholder={'email@example.com'}
                  tabIndex={1}
                  data-testid="sign-in-email"
                  onChange={(e) => {
                    field.onChange(e);
                    setShowCheckYourEmailNote(false);
                  }}
                />
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem className="grid space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">{t('Password')}</Label>
                  {edition !== ApEdition.COMMUNITY &&
                    // Inside the auth card the reset flow is another step, not
                    // another page — the caller hands us a handler for it.
                    (onForgotPassword ? (
                      <button
                        type="button"
                        onClick={onForgotPassword}
                        className="text-gray-11 text-xs hover:text-accent-11 transition-all duration-200"
                      >
                        {t('Forgot your password?')}
                      </button>
                    ) : (
                      <Link
                        to="/forget-password"
                        className="text-gray-11 text-xs hover:text-accent-11 transition-all duration-200"
                      >
                        {t('Forgot your password?')}
                      </Link>
                    ))}
                </div>
                <div className="relative">
                  <Input
                    {...field}
                    required
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder={'********'}
                    className="pr-10"
                    tabIndex={2}
                    data-testid="sign-in-password"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    tabIndex={-1}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-11 hover:text-gray-12"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </Button>
                </div>

                <FormMessage />
              </FormItem>
            )}
          />
          {form?.formState?.errors?.root?.serverError && (
            <FormMessage data-testid="sign-in-error">
              {form.formState.errors.root.serverError.message}
            </FormMessage>
          )}
          <TurnstileWidget {...captcha.widgetProps} />
          <Button
            loading={isPending}
            disabled={captcha.blocked}
            onClick={(e) => form.handleSubmit(onSubmit)(e)}
            tabIndex={3}
            data-testid="sign-in-button"
          >
            {t('Sign in')}
          </Button>
        </form>
      </Form>

      {showCheckYourEmailNote && (
        <div className="mt-4">
          <CheckEmailNote
            email={form.getValues().email}
            type={OtpType.EMAIL_VERIFICATION}
          />
        </div>
      )}
    </>
  );
};

SignInForm.displayName = 'SignIn';

export { SignInForm };

type SignInFormProps = {
  defaultEmail: string;
  onForgotPassword?: () => void;
  onRefused: (refusal: SignInRefusal) => void;
};
