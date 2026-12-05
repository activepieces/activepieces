import { t } from 'i18next';
import { ChevronLeft } from 'lucide-react';
import { useId } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function CardFooter({
  leading,
  onBack,
  primary,
  busy = false,
}: CardFooterProps) {
  const reasonId = useId();
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {leading && (
        <span title={leading.disabledReason} className="shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="px-0 whitespace-nowrap text-gray-11 hover:bg-transparent"
            disabled={busy || leading.disabled}
            aria-describedby={leading.disabledReason ? reasonId : undefined}
            onClick={leading.onClick}
          >
            {leading.label}
          </Button>
          {leading.disabledReason && (
            <span id={reasonId} className="sr-only">
              {leading.disabledReason}
            </span>
          )}
        </span>
      )}
      <div className="ms-auto flex items-center gap-2">
        {onBack && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0 gap-1 pl-1.5 pr-2.5 whitespace-nowrap text-gray-11"
            disabled={busy}
            onClick={onBack}
          >
            <ChevronLeft />
            {t('Back')}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant={primary.destructive ? 'destructive' : 'default'}
          className={cn(
            'shrink-0 px-3.5 font-medium whitespace-nowrap',
            primary.loading && 'disabled:opacity-100',
          )}
          disabled={(busy && !primary.loading) || primary.disabled}
          loading={primary.loading}
          aria-busy={primary.loading || undefined}
          aria-label={primary.loading ? primary.label : undefined}
          onClick={primary.onClick}
        >
          {primary.label}
        </Button>
      </div>
    </div>
  );
}

type CardFooterProps = {
  leading?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    disabledReason?: string;
  };
  onBack?: () => void;
  primary: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    destructive?: boolean;
    loading?: boolean;
  };
  busy?: boolean;
};
