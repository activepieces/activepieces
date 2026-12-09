import { t } from 'i18next';
import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';

import {
  ThemePreference,
  useTheme,
} from '@/components/providers/theme-provider';

export function ThemePicker({ labelledBy }: { labelledBy: string }) {
  const { preference, setPreference } = useTheme();
  const options = themeOptions();

  return (
    <RadioGroupPrimitive.Root
      aria-labelledby={labelledBy}
      value={preference}
      onValueChange={(value) => {
        const next = options.find((option) => option.value === value);
        if (next) {
          setPreference(next.value);
        }
      }}
      className="grid w-[100cqw] grid-cols-1 gap-2 @sm:w-auto @sm:grid-cols-3 @sm:gap-3"
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          className="group flex items-center gap-3 rounded-lg text-left outline-none @sm:flex-col @sm:items-start @sm:gap-1.5"
        >
          <span className="flex h-12 w-20 shrink-0 overflow-hidden rounded-lg border border-gray-6 transition-[box-shadow,border-color] group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-gray-8 group-data-[state=checked]:border-accent-9 group-data-[state=checked]:ring-1 group-data-[state=checked]:ring-accent-9 @sm:h-13 @sm:w-30">
            {option.value === 'system' ? (
              <>
                <ThemePreview theme="light" />
                <ThemePreview theme="dark" />
              </>
            ) : (
              <ThemePreview theme={option.value} />
            )}
          </span>
          <span className="text-sm text-gray-11 group-data-[state=checked]:font-medium group-data-[state=checked]:text-gray-12">
            {option.label}
          </span>
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}

function ThemePreview({ theme }: { theme: 'light' | 'dark' }) {
  return (
    <span
      data-theme={theme}
      aria-hidden
      className="flex min-w-0 flex-1 gap-1 bg-gray-2 p-1"
    >
      <span className="w-1/4 rounded-sm bg-gray-4" />
      <span className="flex min-w-0 flex-1 flex-col gap-1 rounded-sm bg-gray-1 p-1">
        <span className="h-1 w-3/5 rounded-xs bg-gray-6" />
        <span className="h-1 w-4/5 rounded-xs bg-gray-5" />
        <span className="h-1.5 w-1/3 rounded-xs bg-accent-9" />
      </span>
    </span>
  );
}

function themeOptions(): ThemeOption[] {
  return [
    { value: 'light', label: t('Light') },
    { value: 'dark', label: t('Dark') },
    { value: 'system', label: t('System') },
  ];
}

type ThemeOption = {
  value: ThemePreference;
  label: string;
};
