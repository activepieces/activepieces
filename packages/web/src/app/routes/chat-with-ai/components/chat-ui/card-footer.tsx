import { t } from 'i18next';
import { ChevronLeft } from 'lucide-react';
import { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function CardFooter({ leading, onBack, primary }: CardFooterProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      {leading && (
        <CardTextButton
          disabled={leading.disabled}
          onClick={leading.onClick}
        >
          {leading.label}
        </CardTextButton>
      )}
      {onBack && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ms-auto shrink-0 gap-1 ps-1.5 pe-2.5 whitespace-nowrap text-gray-11"
          onClick={onBack}
        >
          <ChevronLeft />
          {t('Back')}
        </Button>
      )}
      {primary && (
        <Button
          type="button"
          size="sm"
          variant={primary.destructive ? 'destructive' : 'default'}
          className={cn(
            'shrink-0 px-3.5 font-medium whitespace-nowrap',
            !onBack && 'ms-auto',
          )}
          disabled={primary.disabled}
          onClick={primary.onClick}
        >
          {primary.label}
        </Button>
      )}
    </div>
  );
}

export function CardTextButton({
  disabled,
  onClick,
  children,
}: CardTextButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="shrink-0 px-0 whitespace-nowrap text-gray-11 hover:bg-transparent"
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

type CardTextButtonProps = {
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
};

type CardFooterProps = {
  leading?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
  };
  onBack?: () => void;
  primary?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    destructive?: boolean;
  };
};
