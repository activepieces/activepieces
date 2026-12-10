import { t } from 'i18next';
import { ArrowLeft } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { CenteredScreen } from '@/components/custom/centered-screen';
import { FullLogo } from '@/components/custom/full-logo';
import { FormError } from '@/components/ui/form';
import { cn } from '@/lib/utils';

export function AuthCard({
  label,
  children,
}: {
  label?: string;
  children: ReactNode;
}) {
  return <CenteredScreen label={label}>{children}</CenteredScreen>;
}

export function AuthLogo() {
  return <FullLogo className="mb-8 h-7" />;
}

export function AuthHeader({
  title,
  description,
  back,
}: {
  title: string;
  description?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col">
      {back}
      <h1 className="text-2xl font-semibold tracking-tight text-gray-12 text-balance">
        {title}
      </h1>
      {description && (
        <p className="mt-2 text-sm text-gray-11 text-pretty">{description}</p>
      )}
    </div>
  );
}

export function AuthBackButton({
  onClick,
  label,
}: {
  onClick: () => void;
  label?: string;
}) {
  return (
    <button type="button" onClick={onClick} className={backClass}>
      <ArrowLeft className="size-4" aria-hidden />
      {label ?? t('Back')}
    </button>
  );
}

export function AuthBackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className={backClass}>
      <ArrowLeft className="size-4" aria-hidden />
      {label}
    </Link>
  );
}

export function AuthFormError({
  message,
  testId,
}: {
  message: string | undefined;
  testId?: string;
}) {
  return (
    <div className="-my-2 min-h-5" aria-live="polite">
      {message && (
        <FormError role="alert" data-testid={testId}>
          {message}
        </FormError>
      )}
    </div>
  );
}

export function AuthFooter({ children }: { children: ReactNode }) {
  return <div className="mt-6 text-sm text-gray-11">{children}</div>;
}

export function AuthTextButton({
  children,
  onClick,
  className,
  testId,
}: {
  children: ReactNode;
  onClick: () => void;
  className?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'rounded-sm font-medium text-gray-12 underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function AuthDivider() {
  return (
    <div className="my-6 flex items-center gap-3 text-xs text-gray-11">
      <div className="h-px flex-1 bg-gray-6" />
      {t('or')}
      <div className="h-px flex-1 bg-gray-6" />
    </div>
  );
}

const backClass =
  'mb-4 flex w-fit items-center gap-1.5 rounded-sm text-sm text-gray-11 outline-none transition-colors duration-(--dur-micro) hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9';
