import { cn } from '@/lib/utils';

import { RUN_STEPS_PANEL } from '../../run-details/run-steps-utils';

const LargeWidgetWrapper = ({
  children,
  containerClassName,
  contentKey,
  footer,
}: {
  children: React.ReactNode;
  containerClassName?: string;
  contentKey?: string;
  footer?: React.ReactNode;
}) => {
  return (
    <div
      style={{ paddingInline: RUN_STEPS_PANEL.left }}
      className={cn(
        'absolute top-[12px] z-40 w-full flex',
        footer
          ? 'pointer-events-none bottom-22 flex-col items-start gap-2'
          : 'justify-center',
      )}
    >
      <div
        key={contentKey}
        className={cn(
          'pointer-events-auto py-1.5 px-3.5 border min-h-11.5  border border-gray-6  bg-gray-1 z-40  w-full animate-fade duration-300 rounded-md  flex flex-wrap items-center justify-between gap-x-3 gap-y-1',
          containerClassName,
        )}
      >
        {children}
      </div>
      {footer && (
        <div className="pointer-events-auto flex min-h-0 flex-col">
          {footer}
        </div>
      )}
    </div>
  );
};
LargeWidgetWrapper.displayName = 'LargeWidgetWrapper';
export default LargeWidgetWrapper;
