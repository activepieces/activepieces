import { LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const CanvasControlButton = ({
  tooltip,
  icon: Icon,
  label,
  iconClassName,
  active = false,
  disabled = false,
  onClick,
}: {
  tooltip: string;
  icon: LucideIcon;
  label?: string;
  iconClassName?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) => {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={label ? 'sm' : 'icon-sm'}
          className={cn(
            { 'bg-gray-5 text-gray-12 hover:bg-gray-5': active },
            { '@max-md:px-2': label },
          )}
          disabled={disabled}
          onClick={onClick}
          aria-label={tooltip}
          aria-pressed={active || undefined}
        >
          <Icon className={cn('size-4', iconClassName)} />
          {label && <span className="@max-md:sr-only">{label}</span>}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top">{tooltip}</TooltipContent>
    </Tooltip>
  );
};

export { CanvasControlButton };
