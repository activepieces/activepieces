import { isNil } from '@activepieces/core-utils';
import {
  PROJECT_COLOR_PALETTE,
  ProjectIcon,
  ProjectType,
} from '@activepieces/shared';
import { Lock, User } from 'lucide-react';
import { useContext } from 'react';

import { Avatar } from '@/components/ui/avatar';
import { SidebarContext } from '@/components/ui/sidebar-shadcn';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

function useSidebarSafe(): string {
  const context = useContext(SidebarContext);
  return context?.state ?? 'expanded';
}

type ApProjectDisplayProps = {
  title: string;
  icon?: ProjectIcon;
  containerClassName?: string;
  titleClassName?: string;
  iconClassName?: string;
  maxLengthToNotShowTooltip?: number;
  projectType: ProjectType;
  inSidebar?: boolean;
  framePersonalIcon?: boolean;
  subtitle?: string;
  subtitleClassName?: string;
  lockIconClassName?: string;
};

export const ApProjectDisplay = ({
  title,
  icon,
  containerClassName = '',
  titleClassName = '',
  iconClassName,
  maxLengthToNotShowTooltip = 30,
  projectType,
  inSidebar = false,
  framePersonalIcon = false,
  subtitle,
  subtitleClassName = '',
  lockIconClassName = 'size-3.5',
}: ApProjectDisplayProps) => {
  const sidebarState = useSidebarSafe();
  const projectAvatar = isNil(icon) ? null : projectType ===
    ProjectType.TEAM ? (
    <Avatar
      className={cn(
        'size-6 flex items-center justify-center rounded-md',
        iconClassName,
      )}
      style={{
        backgroundColor: PROJECT_COLOR_PALETTE[icon.color].color,
        color: PROJECT_COLOR_PALETTE[icon.color].textColor,
      }}
    >
      <span className="[text-box:trim-both_cap_alphabetic]">
        {title.charAt(0).toUpperCase()}
      </span>
    </Avatar>
  ) : framePersonalIcon ? (
    <span
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-md border border-gray-6 bg-gray-3 text-gray-11',
        iconClassName,
      )}
    >
      <Lock className={lockIconClassName} />
    </span>
  ) : (
    <User
      className={cn('size-5 flex items-center justify-center', iconClassName)}
    />
  );

  const shouldShowTooltip = title.length > maxLengthToNotShowTooltip;
  const displayText = shouldShowTooltip
    ? `${title.substring(0, maxLengthToNotShowTooltip)}...`
    : title;

  const content = (
    <div className={`flex items-center gap-2 ${containerClassName}`}>
      {projectAvatar}
      {((inSidebar && sidebarState === 'expanded') || !inSidebar) &&
        (subtitle ? (
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className={cn(titleClassName, 'truncate')}>
              {displayText}
            </span>
            <span className={cn(subtitleClassName, 'truncate')}>
              {subtitle}
            </span>
          </div>
        ) : (
          <span className={cn(titleClassName, 'truncate')}>{displayText}</span>
        ))}
    </div>
  );

  if (!shouldShowTooltip) {
    return content;
  }

  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent side="bottom" align="start">
          {title}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
