import React from 'react';

import { useBuilderStateContext } from '@/app/builder/builder-hooks';
import { LogoPlate } from '@/components/custom/logo-plate';
import { cn } from '@/lib/utils';

const StepNodeLogo = ({
  isSkipped,
  logoUrl,
  displayName,
  children,
}: {
  isSkipped: boolean;
  logoUrl: string;
  displayName: string;
  children?: React.ReactNode;
}) => {
  const canvasOrientation = useBuilderStateContext(
    (state) => state.canvasOrientation,
  );
  const isHorizontal = canvasOrientation === 'horizontal';
  return (
    <div
      className={cn(
        'relative flex items-center justify-center rounded-md shrink-0',
        {
          'opacity-80': isSkipped,
        },
      )}
    >
      <LogoPlate
        src={logoUrl}
        alt={displayName}
        className={cn('rounded-xl border-gray-6/50', {
          'size-9 p-2': !isHorizontal,
          'size-12 p-2.5': isHorizontal,
        })}
        border
        tint
      />
      {children}
    </div>
  );
};

export { StepNodeLogo };
