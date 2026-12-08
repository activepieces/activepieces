import { CircleAlert } from 'lucide-react';
import { ReactNode } from 'react';

/* One short line under a field that says what to type. Red only on the icon. */
export function InputHint({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  return (
    <p id={id} className="flex items-center gap-1.5 text-xs text-gray-11">
      <CircleAlert aria-hidden className="size-3.5 shrink-0 text-danger-9" />
      {children}
    </p>
  );
}
