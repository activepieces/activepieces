import { t } from 'i18next';
import { CircleArrowUp, LucideIcon, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import {
  upgradeBannerMutations,
  upgradeBannerQueries,
} from '../hooks/upgrade-banner-hooks';
import { upgradeBannerUtils } from '../lib/upgrade-banner-utils';

export function UpgradeBanner({ variant = 'release' }: UpgradeBannerProps) {
  const { pathname } = useLocation();
  const { data: state } = upgradeBannerQueries.useBannerState();
  const dismiss = upgradeBannerMutations.useDismiss();
  const tag = upgradeBannerUtils.bannerTag({ state, pathname });

  if (tag === null) {
    return null;
  }

  const tone = VARIANTS[variant];

  return (
    <div className={cn(DASHBOARD_CONTENT_PADDING_X, 'w-full pt-3')}>
      <div
        role="status"
        data-testid="upgrade-banner"
        className={cn(
          'flex items-center gap-3 rounded-xl border py-1.5 pr-1.5 pl-4 text-sm',
          tone.surface,
        )}
      >
        <tone.Icon className={cn('size-4 shrink-0', tone.icon)} />
        <p className="min-w-0 flex-1 text-pretty text-gray-12">
          {tone.message(tag)}
        </p>
        <Button
          variant="outline"
          size="sm"
          className={cn('shrink-0', tone.secondary)}
          asChild
        >
          <Link to="/platform/upgrades" data-testid="upgrade-banner-review">
            {t('Review')}
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('Dismiss')}
          data-testid="upgrade-banner-dismiss"
          className={cn('shrink-0', tone.dismiss)}
          onClick={() => dismiss.mutate({ tag })}
        >
          <X className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function UpgradeAvailableDot() {
  const { data: state } = upgradeBannerQueries.useBannerState();
  if (!upgradeBannerUtils.showDot({ state })) {
    return null;
  }
  return (
    <span
      aria-hidden
      data-testid="upgrade-available-dot"
      className="flex size-2 rounded-full bg-accent-9"
    />
  );
}

const VARIANTS: Record<UpgradeBannerVariant, UpgradeBannerTone> = {
  release: {
    Icon: CircleArrowUp,
    surface: 'border-accent-7 bg-accent-3',
    icon: 'text-accent-11',
    secondary:
      'border-accent-7 bg-transparent text-accent-11 hover:bg-accent-4',
    dismiss: 'text-accent-11 hover:bg-accent-4 hover:text-accent-12',
    message: (tag) =>
      t('{version} is available. See what it changes for this instance.', {
        version: tag,
      }),
  },
};

export type UpgradeBannerVariant = 'release';

type UpgradeBannerProps = {
  variant?: UpgradeBannerVariant;
};

type UpgradeBannerTone = {
  Icon: LucideIcon;
  surface: string;
  icon: string;
  secondary: string;
  dismiss: string;
  message: (tag: string) => string;
};
