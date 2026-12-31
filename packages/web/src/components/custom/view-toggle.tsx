import { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

export function ViewToggle<Value extends string>({
  value,
  onChange,
  options,
  testIdPrefix,
}: {
  value: Value;
  onChange: (value: Value) => void;
  options: ViewToggleOption<Value>[];
  testIdPrefix?: string;
}) {
  return (
    <div className="flex h-8 items-center gap-[2px] rounded-full border border-gray-6 p-[3px]">
      {options.map(({ value: optionValue, label, icon: Icon }) => (
        <button
          key={optionValue}
          type="button"
          aria-label={label}
          aria-pressed={value === optionValue}
          data-testid={testIdPrefix && `${testIdPrefix}-${optionValue}`}
          onClick={() => onChange(optionValue)}
          className={cn(
            'flex h-6 w-8 shrink-0 items-center justify-center rounded-full',
            value === optionValue ? 'bg-gray-3' : 'text-gray-11',
          )}
        >
          <Icon size={15} />
        </button>
      ))}
    </div>
  );
}

export type ViewToggleOption<Value extends string> = {
  value: Value;
  label: string;
  icon: LucideIcon;
};
