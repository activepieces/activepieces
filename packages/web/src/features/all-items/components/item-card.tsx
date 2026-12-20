import { ProjectWithLimits } from '@activepieces/shared';
import { ReactNode } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { projectLook } from '../lib/project-look';

export function ItemCard({
  project,
  label,
  testId,
  onOpen,
  menu,
  children,
}: {
  project: ProjectWithLimits;
  label: string;
  testId: string;
  onOpen: () => void;
  menu?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="group relative h-full" data-testid={`${testId}-shell`}>
      <button
        type="button"
        aria-label={label}
        data-testid={testId}
        onClick={onOpen}
        className={cn(
          CARD_SURFACE,
          'relative h-full w-full overflow-clip text-left transition-shadow hover:shadow-[0_2px_4px_#0A0A0A0F,0_12px_24px_-4px_#0A0A0A1F] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50',
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 right-0 h-[150px] w-[260px] opacity-0 transition-opacity group-hover:opacity-100"
          style={{
            backgroundImage: `radial-gradient(ellipse 90% 90% at 100% 0% in oklab, color-mix(in oklab, ${projectLook.color(
              project,
            )} 22%, transparent) 0%, transparent 70%)`,
          }}
        />
        <div className="relative flex h-full flex-col gap-4">{children}</div>
      </button>
      {menu && <div className="absolute end-3 top-3 z-10">{menu}</div>}
    </div>
  );
}

export function ItemCardsSkeleton({ kind }: { kind: 'flow' | 'table' }) {
  return (
    <section
      className="flex flex-col gap-4"
      data-testid="all-items-loading"
      aria-busy
    >
      <span className="flex h-5 items-center gap-2">
        <Skeleton className="size-2.5 rounded-xs" />
        <Skeleton className="h-3.5 w-28" />
      </span>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <ItemCardSkeleton key={index} kind={kind} />
        ))}
      </div>
    </section>
  );
}

export function ProjectChip({ project }: { project: ProjectWithLimits }) {
  return (
    <Chip dotColor={projectLook.color(project)}>
      {projectLook.name(project)}
    </Chip>
  );
}

export function Chip({
  dotColor,
  children,
}: {
  dotColor?: string;
  children: ReactNode;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 rounded-full border border-gray-6 px-2.5 py-0.5 text-xs leading-4 text-gray-12">
      {dotColor && (
        <span
          className="size-[7px] shrink-0 rounded-xs"
          style={{ backgroundColor: dotColor }}
        />
      )}
      <span className="truncate">{children}</span>
    </span>
  );
}

export function ProjectSection({
  project,
  count,
  children,
}: {
  project: ProjectWithLimits;
  count: number;
  children: ReactNode;
}) {
  return (
    <section
      className="flex flex-col gap-4"
      data-testid="all-items-project-section"
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-12">
        <span
          className="size-2.5 rounded-xs"
          style={{ backgroundColor: projectLook.color(project) }}
        />
        {projectLook.name(project)}
        <span className="font-normal text-gray-11">{count}</span>
      </h3>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {children}
      </div>
    </section>
  );
}

function ItemCardSkeleton({ kind }: { kind: 'flow' | 'table' }) {
  return (
    <div aria-hidden className={CARD_SURFACE}>
      <div className="flex items-center gap-3.5">
        <Skeleton className="size-11 shrink-0 rounded-xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-5/6" />
        </div>
      </div>
      {kind === 'flow' ? (
        <div className="flex items-center rounded-lg bg-gray-2 px-3 py-2.5">
          {Array.from({ length: SKELETON_STEPS }, (_, index) => (
            <span key={index} className="flex items-center">
              {index > 0 && <span className="h-px w-4 bg-gray-6" />}
              <Skeleton className="size-7 bg-gray-4" />
            </span>
          ))}
        </div>
      ) : (
        <Skeleton className="h-[38px] rounded-lg" />
      )}
      <div className="mt-auto flex items-center gap-2">
        {kind === 'flow' && <Skeleton className="h-5 w-12 rounded-full" />}
        <Skeleton className="h-5 w-24 rounded-full" />
        <Skeleton className="ms-auto h-3 w-16" />
      </div>
    </div>
  );
}

const CARD_SURFACE =
  'flex flex-col gap-4 rounded-xl border border-gray-6 bg-gray-1 p-5 shadow-[0_1px_2px_#0A0A0A0A,0_4px_12px_-2px_#0A0A0A14]';
const SKELETON_CARDS = 6;
const SKELETON_STEPS = 4;
