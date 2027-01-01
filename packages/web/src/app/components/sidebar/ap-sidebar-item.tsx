import { isNil } from '@activepieces/core-utils';
import { ApEdition, ApFlagId, TelemetryEventName } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronRight } from 'lucide-react';
import React, { ComponentType, ReactNode, useRef, useState } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';

import { useTelemetry } from '@/components/providers/telemetry-provider';
import {
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { FeatureKey, platformFeatures } from '@/features/billing';
import { flagsHooks } from '@/hooks/flags-hooks';
import { cn } from '@/lib/utils';

import { sidebarItemUtils } from './ap-sidebar-item-utils';
import { sidebarStyles } from './sidebar-styles';
import { useCloseMobileSheet } from './use-close-mobile-sheet';

export const ApSidebarItem = (item: SidebarItemType) => {
  const location = useLocation();
  const { state, isMobile } = useSidebar();
  const closeMobileSheet = useCloseMobileSheet();
  const { capture } = useTelemetry();
  const iconRef = useRef<AnimatedIconHandle | null>(null);
  const [expandOverride, setExpandOverride] = useState<ExpandOverride | null>(
    null,
  );
  const pathname = location.pathname;
  const isLinkActive = item.isActive
    ? item.isActive(pathname)
    : isRouteActive({
        pathname,
        to: item.activeOn ?? item.to,
      });
  const isCollapsed = state === 'collapsed' && !isMobile;
  const subItems = item.subItems ?? [];
  const hasSubItems = subItems.length > 0;
  const isExpanded =
    expandOverride?.pathname === pathname ? expandOverride.open : isLinkActive;
  const showSubItems = hasSubItems && isExpanded && !isCollapsed;
  const isSubItemLocked = (subItem: SidebarSubItemType) =>
    Boolean(item.locked) || Boolean(subItem.locked);
  const isPremium = hasSubItems
    ? subItems.every(isSubItemLocked)
    : Boolean(item.locked);
  const isRowHighlighted = hasSubItems
    ? isLinkActive && !showSubItems
    : isLinkActive;
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const parentFeatureKey =
    item.featureKey ?? subItems.find(isSubItemLocked)?.featureKey;

  const captureLockedClick = ({ path, featureKey }: LockedClick) =>
    capture({
      name: TelemetryEventName.ADMIN_NAV_LOCKED_CLICKED,
      payload: {
        path,
        tier: isNil(featureKey)
          ? undefined
          : platformFeatures.planThatHasFeature({ featureKey, edition }),
      },
    });

  const keepSearchWithinSection = (to: string) => {
    if (!hasSubItems || !isLinkActive) {
      return to;
    }
    const shared = sidebarItemUtils.sectionSearch(location.search);
    return shared === '' ? to : `${to}?${shared}`;
  };

  const isSubItemActive = (subItem: SidebarSubItemType) =>
    isRouteActive({ pathname, to: subItem.to, end: subItem.end });

  const handleSubItemClick = (subItem: SidebarSubItemType) => {
    closeMobileSheet();
    if (
      isSubItemLocked(subItem) &&
      !isRouteActive({ pathname, to: subItem.to, end: true })
    ) {
      captureLockedClick({
        path: subItem.to,
        featureKey: subItem.featureKey ?? item.featureKey,
      });
    }
  };

  const hoverHandlers = {
    onMouseEnter: () => iconRef.current?.startAnimation?.(),
    onMouseLeave: () => iconRef.current?.stopAnimation?.(),
  };

  const plainIcon = item.icon && renderIcon({ Icon: item.icon, ref: iconRef });
  const icon = isPremium ? <PremiumGlyph className="size-4" /> : plainIcon;
  const lockedLabel = `${item.label}, ${t('Requires a plan upgrade')}`;
  const collapsedName = isPremium ? lockedLabel : item.label;

  const collapsedTooltip = isPremium
    ? {
        children: (
          <span className="flex flex-col">
            <span>{item.label}</span>
            <span className="opacity-70">
              <LockedText featureKey={parentFeatureKey} />
            </span>
          </span>
        ),
      }
    : item.label;

  const toggleGroup = () => setExpandOverride({ pathname, open: !isExpanded });

  const handleRowClick = () => {
    closeMobileSheet();
    item.onClick?.();
    if (hasSubItems) {
      setExpandOverride({ pathname: item.to, open: true });
    }
    if (isPremium && !isRouteActive({ pathname, to: item.to, end: true })) {
      captureLockedClick({
        path: item.to,
        featureKey: parentFeatureKey,
      });
    }
  };

  const label = (
    <span
      className={cn(
        'flex flex-1 items-center gap-1.5',
        hasSubItems
          ? sidebarStyles.iconRowLabelBesideAction
          : sidebarStyles.iconRowLabel,
        sidebarStyles.labelFade,
      )}
    >
      <span className="truncate">{item.label}</span>
      {isPremium && (
        <span className="sr-only">{t('Requires a plan upgrade')}</span>
      )}
    </span>
  );

  const button = (
    <SidebarMenuButton
      asChild
      isActive={isRowHighlighted}
      tooltip={collapsedTooltip}
      className={cn(hasSubItems && 'pr-8')}
    >
      <Link
        to={keepSearchWithinSection(item.to)}
        aria-label={isCollapsed ? collapsedName : undefined}
        aria-current={isRowHighlighted ? 'page' : undefined}
        onClick={handleRowClick}
        {...hoverHandlers}
      >
        {icon}
        {label}
        {item.badge && (
          <span
            className={cn(
              'absolute inset-y-0 right-2 flex items-center md:right-[calc(100%-var(--sidebar-width)+1.5rem)]',
              sidebarStyles.labelFade,
            )}
          >
            {item.badge}
          </span>
        )}
      </Link>
    </SidebarMenuButton>
  );

  return (
    <SidebarMenuItem>
      {isPremium ? (
        <LockedTooltip featureKey={parentFeatureKey} disabled={isCollapsed}>
          {button}
        </LockedTooltip>
      ) : (
        button
      )}
      {hasSubItems && (
        <SidebarMenuAction
          aria-label={isExpanded ? t('Collapse') : t('Expand')}
          aria-expanded={showSubItems}
          aria-hidden={isCollapsed || undefined}
          tabIndex={isCollapsed ? -1 : undefined}
          onClick={toggleGroup}
          className="text-gray-9 md:right-auto md:left-[calc(var(--sidebar-width)-1rem-1.75rem)]"
        >
          <ChevronRight
            aria-hidden
            className={cn(sidebarStyles.rotate, isExpanded && 'rotate-90')}
          />
        </SidebarMenuAction>
      )}
      {hasSubItems && (
        <div
          className={cn(
            sidebarStyles.expand,
            'group-data-[collapsible=icon]:invisible group-data-[collapsible=icon]:grid-rows-[0fr] group-data-[collapsible=icon]:opacity-0',
            showSubItems
              ? 'visible grid-rows-[1fr] opacity-100'
              : 'invisible grid-rows-[0fr] opacity-0',
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <SidebarMenuSub>
              {subItems.map((subItem) => {
                const shut = isSubItemLocked(subItem);
                const active = isSubItemActive(subItem);
                const subButton = (
                  <SidebarMenuSubButton asChild isActive={active}>
                    <Link
                      to={keepSearchWithinSection(subItem.to)}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => handleSubItemClick(subItem)}
                    >
                      <span
                        className={cn(
                          'flex flex-1 items-center gap-1.5 whitespace-nowrap',
                          sidebarStyles.iconRowLabel,
                        )}
                      >
                        <span className="truncate">{subItem.label}</span>
                        {shut && !isPremium && (
                          <PremiumMark className="size-3.5" />
                        )}
                      </span>
                    </Link>
                  </SidebarMenuSubButton>
                );
                return (
                  <SidebarMenuSubItem key={subItem.to}>
                    {shut && !isPremium ? (
                      <LockedTooltip
                        featureKey={subItem.featureKey ?? item.featureKey}
                      >
                        {subButton}
                      </LockedTooltip>
                    ) : (
                      subButton
                    )}
                  </SidebarMenuSubItem>
                );
              })}
            </SidebarMenuSub>
          </div>
        </div>
      )}
    </SidebarMenuItem>
  );
};

function LockedText({ featureKey }: { featureKey?: FeatureKey }) {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  if (featureKey === undefined) {
    return t('Not included in your plan');
  }
  return platformFeatures.includedInPlanLabel(
    platformFeatures.planThatHasFeature({ featureKey, edition }),
  );
}

function LockedTooltip({ featureKey, disabled, children }: LockedTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right" align="center" hidden={disabled}>
        <LockedText featureKey={featureKey} />
      </TooltipContent>
    </Tooltip>
  );
}

// Phosphor's "sketch-logo" gem (MIT), traced as a Lucide-style stroke icon.
function PremiumGlyph({ className }: { className: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('shrink-0 text-accent-11', className)}
    >
      <path d="M6.75 3.75h10.5l5.25 6L12 20.75 1.5 9.75z" />
      <path d="M1.5 9.75h21" />
      <path d="M8 9.75 12 3.75l4 6L12 20.75z" />
    </svg>
  );
}

function PremiumMark({ className }: { className: string }) {
  return (
    <>
      <PremiumGlyph className={className} />
      <span className="sr-only">{t('Requires a plan upgrade')}</span>
    </>
  );
}

function isRouteActive({
  pathname,
  to,
  end = false,
}: {
  pathname: string;
  to: string;
  end?: boolean;
}) {
  return matchPath({ path: to, end }, pathname) !== null;
}

function renderIcon({
  Icon,
  ref,
}: {
  Icon: ComponentType<{ className?: string }>;
  ref: React.RefObject<AnimatedIconHandle | null>;
}) {
  return React.createElement(Icon, {
    className: 'size-4 shrink-0 pointer-events-none',
    ref,
  } as { className: string });
}

export type SidebarSubItemType = {
  to: string;
  label: string;
  end?: boolean;
  locked?: boolean;
  featureKey?: FeatureKey;
};

export type SidebarItemType = {
  to: string;
  label: string;
  type: 'link';
  icon?: ComponentType<{ className?: string }>;
  locked?: boolean;
  featureKey?: FeatureKey;
  subItems?: SidebarSubItemType[];
  activeOn?: string;
  isActive?: (pathname: string) => boolean;
  badge?: ReactNode;
  onClick?: () => void;
};

type ExpandOverride = {
  pathname: string;
  open: boolean;
};

type LockedTooltipProps = {
  featureKey?: FeatureKey;
  disabled?: boolean;
  children: React.ReactElement;
};

type LockedClick = {
  path: string;
  featureKey?: FeatureKey;
};

type AnimatedIconHandle = {
  startAnimation: () => void;
  stopAnimation: () => void;
};
