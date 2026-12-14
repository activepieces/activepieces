import { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export const SettingsRow = ({
  label,
  description,
  htmlFor,
  inline = false,
  alignTop = false,
  disabled = false,
  className,
  children,
}: SettingsRowProps) => (
  <div
    className={cn(
      'flex gap-3 border-b border-gray-5 py-4.5 last:border-b-0 md:items-center md:gap-8',
      inline ? 'items-center' : 'flex-col md:flex-row',
      alignTop && 'md:items-start',
      className,
    )}
  >
    <div
      className={cn('flex min-w-0 flex-1 flex-col gap-0.5', {
        'opacity-60': disabled,
      })}
    >
      <label htmlFor={htmlFor} className="text-sm leading-5 font-medium">
        {label}
      </label>
      {description && (
        <div className="text-[13px] leading-[18px] text-gray-11">
          {description}
        </div>
      )}
    </div>
    <div
      className={cn(
        'flex shrink-0 flex-col gap-1.5 md:w-85',
        inline ? 'items-end' : 'w-full',
      )}
    >
      {children}
    </div>
  </div>
);

type SettingsRowProps = {
  label: ReactNode;
  description?: ReactNode;
  htmlFor?: string;
  inline?: boolean;
  alignTop?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
};
