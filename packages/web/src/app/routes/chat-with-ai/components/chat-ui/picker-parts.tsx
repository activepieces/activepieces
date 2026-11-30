import { Search } from 'lucide-react';
import {
  ButtonHTMLAttributes,
  forwardRef,
  KeyboardEvent,
  ReactNode,
} from 'react';

import { chatDom } from '@/features/chat/lib/chat-dom';
import { isEditableTarget } from '@/lib/dom-utils';
import { cn } from '@/lib/utils';

import { ChoiceRow, ChoiceRowProps } from './choice-row';

function focusOnMount(el: HTMLInputElement | null) {
  if (el && !isEditableTarget(document.activeElement)) {
    el.focus({ preventScroll: true });
  }
}

function noop() {
  return undefined;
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
        ref={focusOnMount}
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            chatDom.claimEscape(e.nativeEvent);
            if (value) onChange('');
            else e.currentTarget.blur();
            return;
          }
          onKeyDown?.(e);
        }}
        className="min-w-0 flex-1 bg-transparent text-sm leading-5 text-gray-12 outline-none placeholder:text-gray-9"
      />
    </label>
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
        'inline-flex h-9 items-center gap-3 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-accent-11 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8 disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}

export const ChoiceActionRow = forwardRef<HTMLDivElement, ChoiceActionRowProps>(
  function ChoiceActionRow(
    { action, disabled, selected, tabIndex, onSelect, ...rowProps },
    ref,
  ) {
    return (
      <div
        className={cn(
          'flex min-h-11 items-center gap-3 rounded-lg border border-transparent transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3',
          '[&>[role]]:min-w-0 [&>[role]]:flex-1 [&>[role]]:self-stretch [&>[role]]:min-h-10.5 [&>[role]]:border-0 [&>[role]]:bg-transparent [&>[role]]:hover:bg-transparent',
          action && 'pe-3',
          selected && 'border-accent-5 bg-accent-2 hover:bg-accent-2',
          disabled &&
            'hover:bg-transparent [&>[role]]:cursor-default [&>[role]_svg_circle]:fill-gray-3 [&>[role]_svg_circle]:stroke-gray-7',
        )}
      >
        <ChoiceRow
          {...rowProps}
          ref={ref}
          selected={selected}
          disabled={disabled}
          tabIndex={disabled ? undefined : tabIndex}
          onSelect={disabled ? noop : onSelect}
        />
        {action && <div className="shrink-0">{action}</div>}
      </div>
    );
  },
);

type ChoiceActionRowProps = ChoiceRowProps & {
  action?: ReactNode;
};

type PickerSearchProps = {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
};

type PickerLinkProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: ReactNode;
};
