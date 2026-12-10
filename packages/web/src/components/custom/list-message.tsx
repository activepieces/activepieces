import { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export const ListMessage = ({
  icon,
  title,
  description,
  action,
  testId,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  testId?: string;
  className?: string;
}) => {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-2 px-4 py-12 text-left whitespace-normal',
        className,
      )}
      data-testid={testId}
    >
      {icon && <span className="text-gray-11 [&_svg]:size-5">{icon}</span>}
      <h2 className="text-base font-semibold text-gray-12">{title}</h2>
      {description && <p className="text-sm text-gray-11">{description}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
};
