import { ErrorCode, isNil } from '@activepieces/core-utils';
import {
  OtpType,
  ApEdition,
  ApFlagId,
  TelemetryEventName,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useCallback, useState } from 'react';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useTelemetry } from '@/components/providers/telemetry-provider';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import {
  FROM_QUERY_PARAM,
  pendingRedirect,
  useRedirectAfterLogin,
} from '@/lib/navigation-utils';

import { authMutations } from '../hooks/auth-hooks';
import { authErrorUtils } from '../utils/auth-error-utils';
import { passwordRules } from '../utils/password-validation-utils';

import { AuthFormError } from './auth-card';
import {
  TurnstileWidget,
  useTurnstileSiteKey,
} from './auth-landing/turnstile-widget';
import { CheckEmailNote } from './check-email-note';
import { PasswordInput } from './password-input';
import { PasswordRequirementsList } from './password-validator';

const SignUpForm = ({
  showCheckYourEmailNote,
  setShowCheckYourEmailNote,
}: {
  showCheckYourEmailNote: boolean;
  setShowCheckYourEmailNote: (value: boolean) => void;
}) => {
  const [searchParams] = useSearchParams();
  const websiteName = flagsHooks.useWebsiteBranding()?.websiteName;
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const showNewsLetterCheckbox = newsletterOffered({ edition, websiteName });
  const form = useForm<SignUpSchema>({
    defaultValues: {
      firstName: '',
      lastName: '',
      newsLetter: showNewsLetterCheckbox,
      password: '',
      email: searchParams.get('email') || '',
    },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });
  const password = form.watch('password');

  const redirectAfterLogin = useRedirectAfterLogin();
  const navigate = useNavigate();
  const { capture } = useTelemetry();

  const askToCheckEmail = () => {
    pendingRedirect.remember(searchParams.get(FROM_QUERY_PARAM));
    setShowCheckYourEmailNote(true);
  };

  const { mutate, isPending } = authMutations.useSignUp({
    onSuccess: (data) => {
      if (data.verified) {
        authenticationSession.saveResponse(data, false);
        if (isNil(data.platformId)) {
          navigate('/create-platform');
          return;
        }
        redirectAfterLogin();
      } else {
        askToCheckEmail();
      }
    },
    onError: (error) => {
      setCaptchaReset((count) => count + 1);
      const errorCode = authErrorUtils.code(error);
      capture({
        name: TelemetryEventName.SIGN_UP_FAILED,
        payload: { errorCode: errorCode ?? 'UNKNOWN' },
      });
      if (errorCode === ErrorCode.EMAIL_IS_NOT_VERIFIED) {
        askToCheckEmail();
        return;
      }
      form.setError('root.serverError', {
        message: authErrorUtils.message(error),
      });
    },
  });

  const [captchaToken, setCaptchaToken] = useState<string | undefined>();
  const [captchaUnavailable, setCaptchaUnavailable] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  const handleCaptchaUnavailable = useCallback(() => {
    setCaptchaUnavailable(true);
    capture({
      name: TelemetryEventName.CAPTCHA_UNAVAILABLE,
      payload: { surface: 'password-sign-up' },
    });
  }, [capture]);
  const captchaRequired = !isNil(useTurnstileSiteKey()) && !captchaUnavailable;

  const onSubmit: SubmitHandler<SignUpSchema> = (data) => {
    form.clearErrors('root.serverError');
    capture({
      name: TelemetryEventName.SIGN_UP_SUBMITTED,
      payload: {
        method: 'password',
        ...acquisitionUtils.getAcquisitionParams(),
      },
    });
    mutate({
      ...data,
      firstName: data.firstName.trim(),
      lastName: data.lastName.trim(),
      email: data.email.trim().toLowerCase(),
      trackEvents: true,
      captchaToken,
      attribution: acquisitionUtils.getAcquisitionParams(),
    });
  };

  if (showCheckYourEmailNote) {
    return (
      <CheckEmailNote
        email={form.getValues().email.trim().toLowerCase()}
        type={OtpType.EMAIL_VERIFICATION}
      />
    );
  }

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <div className="grid grid-cols-2 gap-3">
          <FormField
            control={form.control}
            name="firstName"
            rules={{
              validate: (value: string) =>
                value.trim().length > 0 || t('Enter your first name'),
            }}
            render={({ field }) => (
              <FormItem className="flex min-w-0 flex-col gap-2 space-y-0">
                <FormLabel>{t('First name')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="text"
                    autoComplete="given-name"
                    data-testid="sign-up-first-name"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="lastName"
            rules={{
              validate: (value: string) =>
                value.trim().length > 0 || t('Enter your last name'),
            }}
            render={({ field }) => (
              <FormItem className="flex min-w-0 flex-col gap-2 space-y-0">
                <FormLabel>{t('Last name')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="text"
                    autoComplete="family-name"
                    data-testid="sign-up-last-name"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormField
          control={form.control}
          name="email"
          rules={{
            validate: (email: string) =>
              formatUtils.emailRegex.test(email.trim()) ||
              t('Enter an email address like name@work.com.'),
          }}
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2 space-y-0">
              <FormLabel>{t('Email')}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder={t('name@work.com')}
                  data-testid="sign-up-email"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          rules={{ validate: passwordRules.validate }}
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2 space-y-0">
              <FormLabel>{t('Password')}</FormLabel>
              <FormControl>
                <PasswordInput
                  {...field}
                  autoComplete="new-password"
                  data-testid="sign-up-password"
                />
              </FormControl>
              <FormMessage />
              <PasswordRequirementsList
                password={password}
                isSubmitted={form.formState.submitCount > 0}
              />
            </FormItem>
          )}
        />
        {showNewsLetterCheckbox && (
          <FormField
            control={form.control}
            name="newsLetter"
            render={({ field }) => (
              <FormItem className="flex items-center gap-2 space-y-0">
                <FormControl>
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
                <FormLabel className="text-sm font-normal text-gray-11">
                  {t('Send me product updates and newsletters')}
                </FormLabel>
              </FormItem>
            )}
          />
        )}
        <AuthFormError
          message={form.formState.errors.root?.serverError?.message}
          testId="sign-up-server-error"
        />
        <TurnstileWidget
          onToken={setCaptchaToken}
          onUnavailable={handleCaptchaUnavailable}
          resetSignal={captchaReset}
        />
        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={isPending}
          disabled={captchaRequired && isNil(captchaToken)}
          data-testid="sign-up-button"
        >
          {t('Create account')}
        </Button>
      </form>
    </Form>
  );
};

SignUpForm.displayName = 'SignUp';

export { SignUpForm };

function newsletterOffered({
  edition,
  websiteName,
}: {
  edition: ApEdition | null | undefined;
  websiteName: string | undefined;
}): boolean {
  if (!edition || !websiteName) {
    return false;
  }
  switch (edition) {
    case ApEdition.CLOUD:
      return websiteName.toLowerCase() === 'activepieces';
    case ApEdition.ENTERPRISE:
      return false;
    case ApEdition.COMMUNITY:
      return true;
  }
}

type SignUpSchema = {
  email: string;
  firstName: string;
  lastName: string;
  password: string;
  newsLetter: boolean;
};
