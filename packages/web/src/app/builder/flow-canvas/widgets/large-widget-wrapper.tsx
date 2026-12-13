import { cn } from '@/lib/utils';

const LargeWidgetWrapper = ({
  children,
  containerClassName,
  footer,
}: {
  children: React.ReactNode;
  containerClassName?: string;
  footer?: React.ReactNode;
}) => {
  return (
    <div
      className={cn(
        'absolute top-[12px] z-40 w-full px-2 flex',
        footer ? 'flex-col items-start gap-2' : 'justify-center',
      )}
    >
      <div
        className={cn(
          'py-1.5 px-3.5 border min-h-11.5  border border-gray-6  bg-gray-1 z-40  w-full animate-fade duration-300 rounded-md  flex flex-wrap items-center justify-between gap-x-3 gap-y-1',
          containerClassName,
        )}
      >
        {children}
      </div>
      {footer}
    </div>
  );
};
LargeWidgetWrapper.displayName = 'LargeWidgetWrapper';
export default LargeWidgetWrapper;
