import { t } from 'i18next';
import { Lock } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

function ResourceLockWidget({
  lockedBy,
  takeOver,
  className,
}: ResourceLockWidgetProps) {
  return (
    <div
      role="status"
      className={cn(
        'flex min-h-10 max-w-full items-center gap-3 rounded-xl bg-panel py-1 pl-3 pr-1.5 text-sm text-gray-12 shadow-(--over)',
        className,
      )}
    >
      <Lock className="size-4 shrink-0 text-gray-11" />
      <span className="min-w-0 truncate">
        {lockedBy.userId === authenticationSession.getCurrentUserId()
          ? t('Open for editing in another tab or window')
          : t('{name} is editing', { name: lockedBy.userDisplayName })}
        <span className="text-gray-11">
          {' · '}
          {t('View only')}
        </span>
      </span>
      <Button
        variant="outline"
        size="xs"
        className="shrink-0"
        onClick={takeOver}
      >
        {t('Take over')}
      </Button>
    </div>
  );
}

ResourceLockWidget.displayName = 'ResourceLockWidget';
export { ResourceLockWidget };

type ResourceLockWidgetProps = {
  lockedBy: {
    userId: string;
    userDisplayName: string;
  };
  takeOver: () => void;
  className?: string;
};
