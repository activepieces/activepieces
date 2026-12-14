import { LoadingSpinner } from '@/components/custom/spinner';

export const MemberListFooter = ({
  sentinelRef,
  isLoadingMore,
}: {
  sentinelRef: (node: HTMLDivElement | null) => void;
  isLoadingMore: boolean;
}) => (
  <>
    <div ref={sentinelRef} />
    {isLoadingMore && (
      <div className="flex justify-center py-2">
        <LoadingSpinner className="size-4" />
      </div>
    )}
  </>
);
