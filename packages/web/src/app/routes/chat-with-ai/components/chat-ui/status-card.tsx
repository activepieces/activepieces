import { LucideIcon, Plug } from 'lucide-react';
import { ReactNode } from 'react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { cn } from '@/lib/utils';

export function StatusCard({ className, children }: StatusCardProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-xl border border-gray-6 bg-panel p-4 motion-safe:animate-chat-enter',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function StatusCardHeader({
  tile,
  title,
  titleText,
  meta,
  trailing,
  inline,
}: StatusCardHeaderProps) {
  const Box = inline ? 'span' : 'div';
  const titleTooltip = titleText ?? (typeof title === 'string' ? title : null);
  const metaTooltip = typeof meta === 'string' ? meta : null;
  return (
    <Box className="flex min-w-0 items-center gap-3">
      {tile}
      <Box className="flex min-w-0 flex-1 flex-col">
        {titleTooltip === null ? (
          <Box className={TITLE_CLASS}>{title}</Box>
        ) : (
          <TextWithTooltip tooltipMessage={titleTooltip}>
            <Box className={TITLE_CLASS}>{title}</Box>
          </TextWithTooltip>
        )}
        {meta &&
          (metaTooltip === null ? (
            <Box className={META_CLASS}>{meta}</Box>
          ) : (
            <TextWithTooltip tooltipMessage={metaTooltip}>
              <Box className={META_CLASS}>{meta}</Box>
            </TextWithTooltip>
          ))}
      </Box>
      {trailing && (
        <Box className="flex shrink-0 items-center gap-3">{trailing}</Box>
      )}
    </Box>
  );
}

export function StatusCardTile(props: StatusCardTileProps) {
  if (props.kind === 'app') {
    const Fallback = props.fallbackIcon ?? Plug;
    return (
      <LogoPlate
        src={props.summary?.logoUrl}
        alt={props.summary?.displayName ?? ''}
        size="lg"
        border
        className="rounded-[10px] border-gray-5 bg-transparent"
        fallback={
          props.summary?.logoUrl ? undefined : (
            <Fallback aria-hidden className="size-4.5 text-gray-11" />
          )
        }
      />
    );
  }
  const Icon = props.icon;
  return (
    <span aria-hidden className={cn(TILE_CLASS, 'bg-accent-3 text-accent-11')}>
      <Icon className="size-4.5" />
    </span>
  );
}

const TILE_CLASS =
  'flex size-10 shrink-0 items-center justify-center rounded-[10px]';

const TITLE_CLASS = 'line-clamp-2 break-words text-sm font-medium text-gray-12';

const META_CLASS = 'truncate text-[13px] leading-5 text-gray-11';

type StatusCardProps = {
  className?: string;
  children: ReactNode;
};

type StatusCardHeaderProps = {
  tile?: ReactNode;
  title: ReactNode;
  titleText?: string;
  meta?: ReactNode;
  trailing?: ReactNode;
  inline?: boolean;
};

type StatusCardTileProps =
  | {
      kind: 'app';
      summary?: { logoUrl?: string; displayName?: string };
      fallbackIcon?: LucideIcon;
    }
  | { kind: 'bits'; icon: LucideIcon };
