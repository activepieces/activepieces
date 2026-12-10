import { t } from 'i18next';

import { cn } from '@/lib/utils';

export function ViewOnlyNote({
  message,
  className,
}: {
  message?: string;
  className?: string;
}) {
  return (
    <p role="note" className={cn('text-sm text-gray-11', className)}>
      {message ?? t('View only · Ask a project admin to edit')}
    </p>
  );
}
