import { t } from 'i18next';
import { ArrowLeft } from 'lucide-react';

import { FullLogo } from '@/components/custom/full-logo';

export function DrawerShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex w-full flex-col px-8 pb-7 pt-9">
      <div className="mb-5 flex justify-center">
        <FullLogo className="h-7" />
      </div>
      {children}
    </div>
  );
}

export function Heading({
  title,
  subtitle,
  subtitleTestId,
}: {
  title: string;
  subtitle?: string;
  subtitleTestId?: string;
}) {
  return (
    <div className="mb-6 text-center">
      <h1 className={AUTH_TITLE_CLASS}>{title}</h1>
      {subtitle && (
        <p
          className="mx-auto mt-1.5 max-w-[19rem] text-balance text-sm font-medium text-gray-11"
          data-testid={subtitleTestId}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}

export function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mx-auto mb-4 flex items-center gap-1 text-xs text-gray-11 transition-colors hover:text-gray-12"
    >
      <ArrowLeft className="size-3.5" />
      {t('Back')}
    </button>
  );
}

// Every title in the card shares this: Inter at 400 rather than the Sentient
// display serif — on a signup card a headline should read as a calm, modern
// label, not a statement that slows the eye down. 400 is the lightest weight
// actually loaded; 300 would silently fall back and look identical.
export const AUTH_TITLE_CLASS =
  'text-center text-2xl font-normal leading-snug tracking-tight text-balance text-gray-12';
