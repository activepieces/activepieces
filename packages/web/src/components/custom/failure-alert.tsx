import { CircleAlert } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

export function FailureAlert({ title, reason, className }: FailureAlertProps) {
  return (
    <Alert variant="destructive" className={className}>
      <CircleAlert />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription className={cn('break-words', title && 'text-gray-11!')}>
        {reason}
      </AlertDescription>
    </Alert>
  );
}

type FailureAlertProps = {
  title?: React.ReactNode;
  reason: React.ReactNode;
  className?: string;
};
