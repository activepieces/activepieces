import { FlowVersionTemplate } from '@activepieces/shared';
import { Check } from 'lucide-react';

import { PieceIconList } from '@/features/pieces';
import { cn } from '@/lib/utils';

export const FlowCard = ({ flow, isSelected, onClick }: FlowCardProps) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSelected}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg border border-gray-6 p-3 text-left outline-none transition-colors duration-(--dur-micro) hover:bg-gray-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9',
        isSelected && 'border-accent-9 bg-accent-3 hover:bg-accent-3',
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium text-gray-12">
          {flow.displayName}
        </span>
        {flow.description && (
          <span className="line-clamp-2 text-xs text-gray-11">
            {flow.description}
          </span>
        )}
      </div>
      {flow.trigger && (
        <PieceIconList
          trigger={flow.trigger}
          maxNumberOfIconsToShow={3}
          size="sm"
          className="flex shrink-0 gap-1"
          excludeCore={true}
        />
      )}
      <Check
        aria-hidden
        className={cn(
          'size-4 shrink-0 text-accent-11',
          !isSelected && 'invisible',
        )}
      />
    </button>
  );
};

type FlowCardProps = {
  flow: FlowVersionTemplate;
  isSelected: boolean;
  onClick: () => void;
};
