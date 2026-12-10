import { t } from 'i18next';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { statusColors } from '@/lib/status-colors';
import { DataFetchStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

export function DataFetchErrorState({
  entity,
  onRetry,
  variant = 'block',
  className,
}: DataFetchErrorStateProps) {
  const [isRetrying, setIsRetrying] = useState(false);
  const colors = statusColors.of(DataFetchStatus.LOAD_FAILED);

  const handleRetry = async () => {
    if (!onRetry) {
      return;
    }
    setIsRetrying(true);
    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  };

  const title = t("Couldn't load {entity}", { entity });
  const isSection = variant === 'section';

  if (variant === 'inline') {
    return (
      <div
        data-testid="data-fetch-error-state"
        role="alert"
        className={cn(
          'flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 text-sm',
          className,
        )}
      >
        <span className="flex items-center gap-2 whitespace-nowrap text-gray-11">
          <TriangleAlert className={cn('size-4 shrink-0', colors.text)} />
          {title}
        </span>
        {onRetry && (
          <Button
            data-testid="data-fetch-error-retry"
            type="button"
            variant="outline"
            size="sm"
            loading={isRetrying}
            onClick={handleRetry}
          >
            <RefreshCw className="size-3.5" />
            {t('Try again')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="data-fetch-error-state"
      role="alert"
      className={cn(
        'flex w-full flex-col items-center justify-center gap-2 px-4 py-10 text-center',
        { 'py-6': isSection },
        className,
      )}
    >
      <div
        className={cn(
          'flex items-center justify-center',
          isSection ? 'size-8 rounded-lg' : 'size-10 rounded-xl',
          colors.background,
          colors.text,
        )}
      >
        <TriangleAlert className={isSection ? 'size-4' : 'size-5'} />
      </div>
      <p className={cn('font-semibold', isSection ? 'text-base' : 'text-lg')}>
        {title}
      </p>
      {onRetry && (
        <Button
          data-testid="data-fetch-error-retry"
          type="button"
          variant="outline"
          size="sm"
          className={isSection ? 'mt-1' : 'mt-2'}
          loading={isRetrying}
          onClick={handleRetry}
        >
          <RefreshCw className="size-4" />
          {t('Try again')}
        </Button>
      )}
    </div>
  );
}

type DataFetchErrorStateProps = {
  entity: string;
  onRetry?: () => unknown;
  variant?: 'block' | 'section' | 'inline';
  className?: string;
};
