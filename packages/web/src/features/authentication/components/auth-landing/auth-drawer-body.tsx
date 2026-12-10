import { isNil } from '@activepieces/core-utils';
import {
  ApFlagId,
  MAX_FULL_NAME_LENGTH,
  TelemetryEventName,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { HttpStatusCode } from 'axios';
import { t } from 'i18next';
import { Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useState,
} from 'react';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router-dom';
import { z } from 'zod';

import { useTelemetry } from '@/components/providers/telemetry-provider';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import { authMutations } from '@/features/authentication/hooks/auth-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { acquisitionUtils } from '@/lib/acquisition-utils';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import { useRedirectAfterLogin } from '@/lib/navigation-utils';

import { authErrorUtils } from '../../utils/auth-error-utils';
import {
  AuthBackButton,
  AuthDivider,
  AuthFooter,
  AuthFormError,
  AuthHeader,
  AuthTextButton,
} from '../auth-card';
import { ResetPasswordRequest } from '../reset-password-request';
import { SamlLoginForm } from '../saml-login-form';
import { SignInForm } from '../sign-in-form';
import { SignUpForm } from '../sign-up-form';
import {
  ThirdPartyLogin,
  useShowThirdPartyProviders,
} from '../third-party-logins';

import { TurnstileWidget, useTurnstileSiteKey } from './turnstile-widget';

const CODE_LENGTH = 6;

const RESEND_COOLDOWN_SECONDS = 60;

const VERIFIED_HOLD_MS = 1100;

export function AuthDrawerBody({ initialMode }: AuthDrawerBodyProps) {
  const [step, setStep] = useState<Step>(
    authenticationSession.isOnboarding() ? 'name' : 'method',
  );
  const [samlOpen, setSamlOpen] = useState(false);
  const invitedEmail = useSearchParams()[0].get('email') ?? '';
  const [mode, setMode] = useState<AuthMode>(
    invitedEmail.length > 0 ? 'signup' : initialMode,
  );
  const [emailForCode, setEmailForCode] = useState('');
  const [checkEmailNote, setCheckEmailNote] = useState(false);
  const { capture } = useTelemetry();
  const [captchaToken, setCaptchaToken] = useState<string | undefined>();
  const [captchaReset, setCaptchaReset] = useState(0);
  const [captchaUnavailable, setCaptchaUnavailable] = useState(false);
  const handleCaptchaUnavailable = useCallback(() => {
    setCaptchaUnavailable(true);
    capture({
      name: TelemetryEventName.CAPTCHA_UNAVAILABLE,
      payload: { surface: 'code-request' },
    });
  }, [capture]);
  const spendCaptcha = useCallback(() => {
    setCaptchaToken(undefined);
    setCaptchaReset((count) => count + 1);
  }, []);
  const captchaRequired = !isNil(useTurnstileSiteKey()) && !captchaUnavailable;
  const passwordlessAvailable = usePasswordlessAvailable();
  const challengeApplies =
    passwordlessAvailable &&
    !samlOpen &&
    (step === 'method' || step === 'code');

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={samlOpen ? 'saml' : step}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
        >
          <AuthStep
            step={step}
            setStep={setStep}
            samlOpen={samlOpen}
            setSamlOpen={setSamlOpen}
            mode={mode}
            setMode={setMode}
            emailForCode={emailForCode}
            setEmailForCode={setEmailForCode}
            checkEmailNote={checkEmailNote}
            setCheckEmailNote={setCheckEmailNote}
            invitedEmail={invitedEmail}
            captchaToken={captchaToken}
            captchaRequired={captchaRequired}
            onCaptchaSpent={spendCaptcha}
          />
        </motion.div>
      </AnimatePresence>
      {challengeApplies && (
        <TurnstileWidget
          onToken={setCaptchaToken}
          onUnavailable={handleCaptchaUnavailable}
          resetSignal={captchaReset}
        />
      )}
    </>
  );
}

function AuthStep({
  step,
  setStep,
  samlOpen,
  setSamlOpen,
  mode,
  setMode,
  emailForCode,
  setEmailForCode,
  checkEmailNote,
  setCheckEmailNote,
  invitedEmail,
  captchaToken,
  captchaRequired,
  onCaptchaSpent,
}: AuthStepProps) {
  const { data: emailAuthEnabledFlag } = flagsHooks.useFlag<boolean>(
    ApFlagId.EMAIL_AUTH_ENABLED,
  );
  const { data: userCreated } = flagsHooks.useFlag<boolean>(
    ApFlagId.USER_CREATED,
  );
  const firstUser = userCreated !== true;
  const effectiveMode: AuthMode = firstUser ? 'signup' : mode;
  const isSignUp = effectiveMode === 'signup';
  const emailAuthEnabled = emailAuthEnabledFlag ?? true;
  const passwordlessAvailable = usePasswordlessAvailable();
  const showThirdParty = useShowThirdPartyProviders();
  const openSaml = () => setSamlOpen(true);

  useEffect(() => {
    if (step !== 'verified') {
      return;
    }
    const timer = setTimeout(() => setStep('name'), VERIFIED_HOLD_MS);
    return () => clearTimeout(timer);
  }, [step, setStep]);

  const abandonOnboarding = useCallback(() => {
    authenticationSession.clearSession();
    setStep('method');
  }, [setStep]);

  if (samlOpen) {
    return (
      <>
        <AuthHeader
          back={<AuthBackButton onClick={() => setSamlOpen(false)} />}
          title={t('Sign in with SSO')}
          description={t(
            "Enter your work email. We'll take you to your company's sign-in page.",
          )}
        />
        <SamlLoginForm />
      </>
    );
  }

  if (step === 'verified') {
    return <VerifiedFlash />;
  }

  if (step === 'name') {
    return (
      <>
        <AuthHeader
          title={t('What should we call you?')}
          description={t(
            'We use your name to greet you and to name your organization.',
          )}
        />
        <NameStep onSessionRejected={abandonOnboarding} />
      </>
    );
  }

  if (!emailAuthEnabled) {
    return (
      <>
        <AuthHeader title={t('Sign in')} />
        <ThirdPartyLogin onSamlClick={openSaml} />
      </>
    );
  }

  if (!passwordlessAvailable) {
    return (
      <>
        <AuthHeader
          title={isSignUp ? t('Create your account') : t('Sign in')}
        />
        {showThirdParty && (
          <>
            <ThirdPartyLogin onSamlClick={openSaml} />
            <AuthDivider />
          </>
        )}
        {isSignUp ? (
          <SignUpForm
            showCheckYourEmailNote={checkEmailNote}
            setShowCheckYourEmailNote={setCheckEmailNote}
          />
        ) : (
          <SignInForm />
        )}
        {!firstUser && <ModeSwitch mode={mode} onSwitch={setMode} />}
      </>
    );
  }

  if (step === 'password') {
    return (
      <>
        <AuthHeader
          back={<AuthBackButton onClick={() => setStep('method')} />}
          title={
            isSignUp ? t('Create your account') : t('Sign in with password')
          }
        />
        {isSignUp ? (
          <SignUpForm
            showCheckYourEmailNote={checkEmailNote}
            setShowCheckYourEmailNote={setCheckEmailNote}
          />
        ) : (
          <SignInForm onForgotPassword={() => setStep('reset')} />
        )}
      </>
    );
  }

  if (step === 'reset') {
    return (
      <ResetPasswordRequest
        back={<AuthBackButton onClick={() => setStep('password')} />}
      />
    );
  }

  if (step === 'code') {
    return (
      <CodeStep
        captchaToken={captchaToken}
        captchaRequired={captchaRequired}
        onCaptchaSpent={onCaptchaSpent}
        email={emailForCode}
        onBack={() => setStep('method')}
        onNeedsName={() => setStep('verified')}
      />
    );
  }

  return (
    <>
      <AuthHeader
        title={
          isSignUp
            ? t('Create your account')
            : t('Sign in or create an account')
        }
      />
      {showThirdParty && (
        <>
          <ThirdPartyLogin onSamlClick={openSaml} />
          <AuthDivider />
        </>
      )}
      <EmailStep
        mode={effectiveMode}
        invitedEmail={invitedEmail}
        captchaToken={captchaToken}
        captchaRequired={captchaRequired}
        onCaptchaSpent={onCaptchaSpent}
        onCodeSent={(email) => {
          setEmailForCode(email);
          setStep('code');
        }}
      />
      <AuthFooter>
        <AuthTextButton
          onClick={() => setStep('password')}
          testId="auth-use-password"
        >
          {isSignUp
            ? t('Sign up with a password')
            : t('Sign in with a password')}
        </AuthTextButton>
      </AuthFooter>
      <LegalNote />
    </>
  );
}

function LegalNote() {
  const { data: termsUrl } = flagsHooks.useFlag<string>(
    ApFlagId.TERMS_OF_SERVICE_URL,
  );
  const { data: privacyUrl } = flagsHooks.useFlag<string>(
    ApFlagId.PRIVACY_POLICY_URL,
  );

  if (isNil(termsUrl) && isNil(privacyUrl)) {
    return null;
  }

  return (
    <p className="mt-6 border-t border-gray-6 pt-4 text-xs text-gray-11 text-pretty">
      {t('By continuing, you agree to our')}{' '}
      {!isNil(termsUrl) && (
        <a
          href={termsUrl}
          target="_blank"
          rel="noreferrer"
          className={legalLinkClass}
        >
          {t('Terms of Service')}
        </a>
      )}
      {!isNil(termsUrl) && !isNil(privacyUrl) && ` ${t('and')} `}
      {!isNil(privacyUrl) && (
        <a
          href={privacyUrl}
          target="_blank"
          rel="noreferrer"
          className={legalLinkClass}
        >
          {t('Privacy Policy')}
        </a>
      )}
    </p>
  );
}

function EmailStep({
  mode,
  invitedEmail,
  captchaToken,
  captchaRequired,
  onCaptchaSpent,
  onCodeSent,
}: EmailStepProps) {
  const form = useForm<EmailSchema>({
    resolver: zodResolver(EmailZodSchema),
    defaultValues: { email: invitedEmail },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const email = form.watch('email');
  const showWorkEmailHint =
    mode === 'signup' &&
    formatUtils.emailRegex.test(email.trim()) &&
    isPersonalEmail(email);

  const { capture } = useTelemetry();
  const { mutate, isPending } = authMutations.useRequestEmailCode({
    onSuccess: () => {
      onCaptchaSpent();
      onCodeSent(form.getValues().email.trim());
    },
    onError: (error) => {
      onCaptchaSpent();
      form.setError('root.serverError', {
        message: authErrorUtils.message(error),
      });
    },
  });

  const onSubmit: SubmitHandler<EmailSchema> = (data) => {
    form.clearErrors('root.serverError');
    if (mode === 'signup') {
      capture({
        name: TelemetryEventName.SIGN_UP_SUBMITTED,
        payload: {
          method: 'email_code',
          ...acquisitionUtils.getAcquisitionParams(),
        },
      });
    }
    mutate({ email: data.email.trim(), captchaToken });
  };

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(onSubmit)}
        noValidate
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
                  data-testid="auth-email"
                />
              </FormControl>
              {showWorkEmailHint && (
                <FormDescription className="text-xs">
                  {t('Use your work email for better personalization.')}
                </FormDescription>
              )}
              <FormMessage />
            </FormItem>
          )}
        />
        <AuthFormError
          message={form.formState.errors.root?.serverError?.message}
        />
        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={isPending}
          disabled={captchaRequired && isNil(captchaToken)}
          data-testid="auth-continue"
        >
          {t('Continue with email')}
        </Button>
      </form>
    </Form>
  );
}

function VerifiedFlash() {
  return (
    <div className="flex items-center gap-3 py-8">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-3 text-success-11">
        <Check className="size-5" aria-hidden />
      </div>
      <p className="text-base font-semibold text-gray-12">
        {t('Email verified')}
      </p>
    </div>
  );
}

function NameStep({ onSessionRejected }: NameStepProps) {
  const redirectAfterLogin = useRedirectAfterLogin();
  const form = useForm<FullNameSchema>({
    resolver: zodResolver(FullNameZodSchema),
    defaultValues: { fullName: '' },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const { mutate, isPending } = authMutations.useCompleteSignUp({
    onSuccess: (data) => {
      authenticationSession.saveResponse(data, false);
      redirectAfterLogin();
    },
    onError: (error) => {
      if (
        api.isError(error) &&
        error.response?.status === HttpStatusCode.Unauthorized
      ) {
        onSessionRejected();
        return;
      }
      form.setError('root.serverError', {
        message: authErrorUtils.message(error),
      });
    },
  });

  const onSubmit: SubmitHandler<FullNameSchema> = (data) => {
    form.clearErrors('root.serverError');
    mutate({
      fullName: data.fullName.trim(),
      attribution: acquisitionUtils.getAcquisitionParams(),
    });
  };

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(onSubmit)}
        noValidate
      >
        <FormField
          control={form.control}
          name="fullName"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2 space-y-0">
              <FormLabel>{t('Full name')}</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  autoFocus
                  type="text"
                  autoComplete="name"
                  data-testid="auth-full-name"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <AuthFormError
          message={form.formState.errors.root?.serverError?.message}
        />
        <Button
          type="submit"
          size="lg"
          loading={isPending}
          className="w-full"
          data-testid="auth-name-continue"
        >
          {t('Continue')}
        </Button>
      </form>
    </Form>
  );
}

function CodeStep({
  captchaToken,
  captchaRequired,
  onCaptchaSpent,
  email,
  onBack,
  onNeedsName,
}: CodeStepProps) {
  const [code, setCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);
  const redirectAfterLogin = useRedirectAfterLogin();
  const { capture } = useTelemetry();

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const { mutate: verify, isPending: isVerifying } =
    authMutations.useVerifyEmailCode({
      onSuccess: (data) => {
        authenticationSession.saveResponse(data, false);
        if (isNil(data.platformId)) {
          onNeedsName();
          return;
        }
        redirectAfterLogin();
      },
      onError: (error) => {
        setCode('');
        setErrorMessage(authErrorUtils.message(error));
        capture({
          name: TelemetryEventName.EMAIL_CODE_REJECTED,
          payload: { errorCode: authErrorUtils.code(error) ?? 'UNKNOWN' },
        });
      },
    });

  const { mutate: resend, isPending: isResending } =
    authMutations.useRequestEmailCode({
      onSuccess: () => {
        setCooldown(RESEND_COOLDOWN_SECONDS);
        capture({
          name: TelemetryEventName.EMAIL_CODE_RESEND_REQUESTED,
          payload: {},
        });
      },
      onError: (error) => {
        setErrorMessage(authErrorUtils.message(error));
      },
    });

  const handleChange = (value: string) => {
    setErrorMessage(undefined);
    setCode(value);
    if (value.length === CODE_LENGTH) {
      verify({
        email,
        code: value,
        captchaToken,
        attribution: acquisitionUtils.getAcquisitionParams(),
      });
      onCaptchaSpent();
    }
  };

  return (
    <>
      <AuthHeader
        back={<AuthBackButton onClick={onBack} />}
        title={t('Check your email')}
        description={t('Enter the 6-digit code we sent to {email}.', {
          email,
        })}
      />
      <div className="flex flex-col gap-4">
        <InputOTP
          maxLength={CODE_LENGTH}
          value={code}
          onChange={handleChange}
          disabled={isVerifying || (captchaRequired && isNil(captchaToken))}
          autoFocus
          aria-label={t('Code')}
          data-testid="auth-code"
        >
          <InputOTPGroup>
            {Array.from({ length: CODE_LENGTH }).map((_, index) => (
              <InputOTPSlot key={index} index={index} />
            ))}
          </InputOTPGroup>
        </InputOTP>
        <AuthFormError message={errorMessage} />
        <div className="text-sm text-gray-11">
          {cooldown > 0 ? (
            <span className="tabular-nums">
              {t('Send a new code in {seconds}s', { seconds: cooldown })}
            </span>
          ) : (
            <AuthTextButton
              onClick={() => {
                if (isResending || (captchaRequired && isNil(captchaToken))) {
                  return;
                }
                resend({ email, captchaToken });
                onCaptchaSpent();
              }}
            >
              {t('Send a new code')}
            </AuthTextButton>
          )}
        </div>
      </div>
    </>
  );
}

function ModeSwitch({
  mode,
  onSwitch,
}: {
  mode: AuthMode;
  onSwitch: (mode: AuthMode) => void;
}) {
  return (
    <AuthFooter>
      {mode === 'signup'
        ? t('Already have an account?')
        : t("Don't have an account?")}{' '}
      <AuthTextButton
        onClick={() => onSwitch(mode === 'signup' ? 'signin' : 'signup')}
        testId="auth-switch-mode"
      >
        {mode === 'signup' ? t('Sign in') : t('Sign up')}
      </AuthTextButton>
    </AuthFooter>
  );
}

function usePasswordlessAvailable(): boolean {
  const { data: codeAuthEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.EMAIL_CODE_AUTH_ENABLED,
  );
  const { data: emailAuthEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.EMAIL_AUTH_ENABLED,
  );
  const { data: smtpConfigured } = flagsHooks.useFlag<boolean>(
    ApFlagId.SMTP_CONFIGURED,
  );
  return !!codeAuthEnabled && (emailAuthEnabled ?? true) && !!smtpConfigured;
}

function isPersonalEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split('@')[1];
  if (!domain) {
    return false;
  }
  return (
    PERSONAL_EMAIL_DOMAINS.has(domain) ||
    PERSONAL_EMAIL_PREFIXES.some((prefix) => domain.startsWith(prefix))
  );
}

const legalLinkClass =
  'underline underline-offset-2 transition-colors duration-(--dur-micro) hover:text-gray-12';

const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'msn.com',
  'protonmail.com',
  'proton.me',
  'mail.com',
  'zoho.com',
  'yandex.com',
  'qq.com',
  '163.com',
  '126.com',
  'naver.com',
  'web.de',
  'orange.fr',
  'free.fr',
]);

const PERSONAL_EMAIL_PREFIXES = [
  'yahoo.',
  'hotmail.',
  'outlook.',
  'live.',
  'gmx.',
];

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

const FullNameZodSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, 'Enter your name.')
    .max(MAX_FULL_NAME_LENGTH, 'Names can be at most 100 characters'),
});

type FullNameSchema = z.infer<typeof FullNameZodSchema>;

type CodeStepProps = {
  captchaToken: string | undefined;
  captchaRequired: boolean;
  onCaptchaSpent: () => void;
  email: string;
  onBack: () => void;
  onNeedsName: () => void;
};

type EmailStepProps = {
  mode: AuthMode;
  invitedEmail: string;
  captchaToken: string | undefined;
  captchaRequired: boolean;
  onCaptchaSpent: () => void;
  onCodeSent: (email: string) => void;
};

type NameStepProps = {
  onSessionRejected: () => void;
};

type AuthDrawerBodyProps = {
  initialMode: AuthMode;
};

type AuthStepProps = {
  step: Step;
  setStep: Dispatch<SetStateAction<Step>>;
  samlOpen: boolean;
  setSamlOpen: Dispatch<SetStateAction<boolean>>;
  mode: AuthMode;
  setMode: Dispatch<SetStateAction<AuthMode>>;
  emailForCode: string;
  setEmailForCode: Dispatch<SetStateAction<string>>;
  checkEmailNote: boolean;
  setCheckEmailNote: Dispatch<SetStateAction<boolean>>;
  invitedEmail: string;
  captchaToken: string | undefined;
  captchaRequired: boolean;
  onCaptchaSpent: () => void;
};

type Step = 'method' | 'code' | 'verified' | 'name' | 'password' | 'reset';

export type AuthMode = 'signin' | 'signup';
