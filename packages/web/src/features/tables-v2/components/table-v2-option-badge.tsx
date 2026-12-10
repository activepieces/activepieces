import { ColorName } from '@activepieces/shared';

import { cn } from '@/lib/utils';

import { tableV2OptionColor } from '../lib/table-v2-option-color';

export function TableV2OptionBadge({
  value,
  color,
  className,
}: TableV2OptionBadgeProps) {
  return (
    <span
      dir="auto"
      className={cn(
        'inline-flex h-5 max-w-full min-w-0 items-center rounded-md border border-gray-6 bg-gray-3 px-1.5 text-xs font-medium text-gray-12',
        className,
      )}
      style={tableV2OptionColor.buildColorStyle(color)}
    >
      <span className="truncate">{value}</span>
    </span>
  );
}

type TableV2OptionBadgeProps = {
  value: string;
  color: ColorName | null | undefined;
  className?: string;
};
