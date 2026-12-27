import { CircleAlert } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

export function FailureAlert({
  title,
  reason,
  action,
  className,
}: FailureAlertProps) {
  return (
    <Alert
      variant="destructive"
      className={cn(
        'gap-x-2 rounded-lg border-0 bg-danger-2 p-3 *:[svg]:text-danger-10',
        className,
      )}
    >
      <CircleAlert />
      {title && (
        <AlertTitle className="font-semibold text-danger-12">
          {title}
        </AlertTitle>
      )}
      <AlertDescription className="break-words text-danger-11">
        {reason}
      </AlertDescription>
      {action && <div className="col-start-2 mt-2">{action}</div>}
    </Alert>
  );
}

type FailureAlertProps = {
  title?: React.ReactNode;
  reason: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
};
