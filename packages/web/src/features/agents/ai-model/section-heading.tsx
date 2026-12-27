import { cn } from '@/lib/utils';

export function SectionHeading({
  dot,
  label,
  hint,
}: {
  dot: string;
  label: string;
  hint?: string;
}) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="flex items-center gap-2 text-xs font-semibold tracking-wider text-gray-11 uppercase">
        <span className={cn('size-1.5 rounded-full', dot)} />
        {label}
      </span>
      {hint && <span className="text-xs text-gray-11">{hint}</span>}
    </span>
  );
}
