import { t } from 'i18next';
import { Search } from 'lucide-react';
import { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { ChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { AskCard } from './ask-card';
import { CardTextButton } from './card-footer';
import { ChatStatusIcon } from './chat-status';

export function OneRowCard({
  tile,
  title,
  meta,
  metaTone = 'default',
  action,
  onSkip,
}: OneRowCardProps) {
  return (
    <AskCard>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-48 flex-1 items-center gap-3">
          {tile}
          <div className="flex min-w-0 flex-1 flex-col">
            <TextWithTooltip tooltipMessage={title}>
              <div className="truncate text-sm font-medium text-gray-12">
                {title}
              </div>
            </TextWithTooltip>
            <div className="flex min-w-0 items-center gap-1.5">
              {metaTone === 'error' && (
                <ChatStatusIcon
                  status={ChatStatus.FAILED}
                  className="size-3.5"
                />
              )}
              <TextWithTooltip tooltipMessage={meta}>
                <div className="truncate text-[13px] leading-5 text-gray-11">
                  {meta}
                </div>
              </TextWithTooltip>
            </div>
          </div>
        </div>
        <div className="ms-auto flex shrink-0 items-center gap-3 @max-chat-sm/chat:w-full">
          {onSkip && (
            <CardTextButton onClick={onSkip}>{t('Skip')}</CardTextButton>
          )}
          <Button
            type="button"
            size="sm"
            variant={action.quiet ? 'outline' : 'default'}
            className="ms-auto px-3.5 font-medium"
            disabled={action.disabled}
            aria-label={action.ariaLabel}
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        </div>
      </div>
    </AskCard>
  );
}

export function PickerSearch({
  value,
  placeholder,
  onChange,
  onKeyDown,
}: PickerSearchProps) {
  return (
    <label className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-gray-6 bg-panel px-3 focus-within:ring-1 focus-within:ring-gray-8">
      <Search aria-hidden className="size-4 shrink-0 text-gray-9" />
      <input
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            chatDom.claimEscape(e.nativeEvent);
            onChange('');
            return;
          }
          onKeyDown?.(e);
        }}
        className="min-w-0 flex-1 bg-transparent text-sm leading-5 text-gray-12 outline-none placeholder:text-gray-9"
      />
    </label>
  );
}

export function PickerNoMatch({ text, onClear }: PickerNoMatchProps) {
  return (
    <div className="flex min-h-11 items-center gap-3 px-3 text-sm text-gray-11">
      <span className="min-w-0 flex-1">{text}</span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0"
        onClick={onClear}
      >
        {t('Clear search')}
      </Button>
    </div>
  );
}

export function PickerLink({
  icon,
  className,
  children,
  ...props
}: PickerLinkProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-9 items-center gap-2 self-start whitespace-nowrap rounded-lg px-3 text-sm font-medium text-accent-11 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8 disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}

export function matchesQuery({
  query,
  texts,
}: {
  query: string;
  texts: string[];
}): boolean {
  const needle = query.trim().toLowerCase();
  return (
    needle === '' || texts.some((text) => text.toLowerCase().includes(needle))
  );
}

export const PICKER_SEARCH_MIN = 6;

type OneRowCardProps = {
  tile?: ReactNode;
  title: string;
  meta: string;
  metaTone?: 'default' | 'error';
  action: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    quiet?: boolean;
    ariaLabel?: string;
  };
  onSkip?: () => void;
};

type PickerSearchProps = {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
};

type PickerNoMatchProps = {
  text: string;
  onClear: () => void;
};

type PickerLinkProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: ReactNode;
};
