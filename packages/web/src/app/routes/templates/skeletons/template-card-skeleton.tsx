import { Skeleton } from '@/components/ui/skeleton';

export const TemplateCardSkeleton = (_props: TemplateCardSkeletonProps) => {
  return (
    <div className="flex w-full flex-col gap-3 rounded-xl border sm:min-h-44 border-gray-6 p-4">
      <div className="flex h-8 items-center gap-1">
        <Skeleton className="size-[25px] rounded-md" />
        <Skeleton className="size-[25px] rounded-md" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    </div>
  );
};

type TemplateCardSkeletonProps = {
  showCategoryCarouselButton?: boolean;
};
