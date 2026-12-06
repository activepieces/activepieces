import {
  PROJECT_COLOR_PALETTE,
  ProjectType,
  ProjectWithLimits,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function ItemCard({
  project,
  label,
  onOpen,
  children,
}: {
  project: ProjectWithLimits;
  label: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <div className="group relative h-full">
      <button
        type="button"
        aria-label={label}
        onClick={onOpen}
        className="relative flex h-full w-full flex-col gap-4 overflow-clip rounded-xl border border-gray-6 bg-gray-1 p-5 text-left shadow-[0_1px_2px_#0A0A0A0A,0_4px_12px_-2px_#0A0A0A14] transition-shadow hover:shadow-[0_2px_4px_#0A0A0A0F,0_12px_24px_-4px_#0A0A0A1F] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 right-0 h-[150px] w-[260px] opacity-0 transition-opacity group-hover:opacity-100"
          style={{
            backgroundImage: `radial-gradient(ellipse 90% 90% at 100% 0% in oklab, color-mix(in oklab, ${projectColor(
              project,
            )} 22%, transparent) 0%, transparent 70%)`,
          }}
        />
        <div className="relative flex h-full flex-col gap-4">{children}</div>
      </button>
    </div>
  );
}

export function ProjectChip({ project }: { project: ProjectWithLimits }) {
  return <Chip dotColor={projectColor(project)}>{projectName(project)}</Chip>;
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
    <section className="flex flex-col gap-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-12">
        <span
          className="size-2.5 rounded-xs"
          style={{ backgroundColor: projectColor(project) }}
        />
        {projectName(project)}
        <span className="font-normal text-gray-11">{count}</span>
      </h3>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {children}
      </div>
    </section>
  );
}

export function SegmentedTabs<Value extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: Value; label: string; count: number }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <div className="flex h-8 items-center gap-[2px] rounded-full border border-gray-6 p-[3px]">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'flex h-6 items-center gap-1.5 rounded-full px-2.5 text-sm leading-4 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50',
            option.value === value
              ? 'bg-gray-3 text-gray-12'
              : 'text-gray-11 hover:text-gray-12',
          )}
        >
          {option.label}
          <span className="text-xs text-gray-11">{option.count}</span>
        </button>
      ))}
    </div>
  );
}

function projectColor(project: ProjectWithLimits): string {
  if (project.type === ProjectType.PERSONAL) return PERSONAL_COLOR;
  return PROJECT_COLOR_PALETTE[project.icon.color].color;
}

function projectOnColor(project: ProjectWithLimits): string {
  if (project.type === ProjectType.PERSONAL) return 'var(--gray-1)';
  return PROJECT_COLOR_PALETTE[project.icon.color].textColor;
}

function projectName(project: ProjectWithLimits): string {
  return project.type === ProjectType.PERSONAL
    ? t('Personal Project')
    : project.displayName;
}

const PERSONAL_COLOR = 'var(--gray-11)';

export const projectLook = {
  color: projectColor,
  onColor: projectOnColor,
  name: projectName,
};
