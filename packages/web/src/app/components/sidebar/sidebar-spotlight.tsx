import { InviteRewardSurface } from '@activepieces/shared';
import { t } from 'i18next';
import { Gem, Gift, LucideIcon, X } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { billingDialogHooks, billingUtils } from '@/features/billing';
import {
  SELF_SERVE_TRIAL_DAYS,
  selfServeTrialHooks,
} from '@/features/billing/hooks/self-serve-trial-hooks';
import { useInviteOffer } from '@/features/members';
import { platformHooks } from '@/hooks/platform-hooks';
import { timedDismissal } from '@/lib/timed-dismissal';
import { cn } from '@/lib/utils';

export function SidebarSpotlight() {
  const { platform } = platformHooks.useCurrentPlatform();
  const offersTrial = selfServeTrialHooks.useShouldOfferTrial();
  const { openDialog: openTrial } =
    billingDialogHooks.useSelfServeTrialDialogStore();
  const invite = useInviteOffer(InviteRewardSurface.SIDEBAR_CARD);
  const dismissal = spotlightDismissal.useDismissal({
    platformId: platform.id,
  });
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = useReducedMotion();

  const slides = [
    ...(offersTrial || PREVIEW_ALL
      ? [
          {
            id: 'trial',
            icon: Gem,
            tint: 'var(--accent-9)',
            title: t('Try Enterprise free'),
            body: t(
              'Unlock SSO, audit logs, and every Enterprise feature for {days} days.',
              { days: SELF_SERVE_TRIAL_DAYS },
            ),
            cta: t('Start free trial'),
            onClick: () => openTrial({}),
          },
        ]
      : []),
    ...(invite.rewards.visible || PREVIEW_ALL
      ? [
          {
            id: 'invite',
            icon: Gift,
            tint: 'var(--success-9)',
            title: t('Invite teammates, earn credits'),
            body: t('Get {credits} credits for every teammate who joins.', {
              credits: billingUtils.formatCredits(
                invite.rewards.creditsPerInvite,
              ),
            }),
            cta: t('Invite teammates'),
            onClick: invite.openInvite,
          },
        ]
      : []),
  ];
  const slide = slides[Math.min(index, slides.length - 1)];
  const rotates =
    slides.length > 1 && !paused && !reducedMotion && !dismissal.isDismissed;

  useEffect(() => {
    if (!rotates) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % slides.length),
      ROTATE_MS,
    );
    return () => window.clearInterval(timer);
  }, [rotates, slides.length]);

  return (
    <>
      {slide && !dismissal.isDismissed && (
        <div
          className="relative flex w-full flex-col overflow-hidden rounded-xl border bg-gray-1 shadow-xs"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <div
            key={slide.id}
            className="flex flex-col animate-in fade-in duration-500"
          >
            <SpotlightArt icon={slide.icon} tint={slide.tint} />
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('Dismiss')}
              onClick={dismissal.dismiss}
              className="absolute top-1.5 right-1.5 text-gray-11 hover:bg-gray-1/70"
            >
              <X className="size-3.5" />
            </Button>
            <div className="flex flex-col gap-1 px-3 pt-2.5 pb-3">
              <span className="text-sm font-semibold text-gray-12">
                {slide.title}
              </span>
              <span className="text-xs leading-4 text-gray-11">
                {slide.body}
              </span>
              <div className="flex items-center justify-between pt-2">
                <Button size="xs" onClick={slide.onClick}>
                  {slide.cta}
                </Button>
                {slides.length > 1 && (
                  <div className="flex items-center gap-1">
                    {slides.map((candidate, position) => (
                      <button
                        key={candidate.id}
                        type="button"
                        aria-label={candidate.title}
                        aria-current={candidate.id === slide.id}
                        onClick={() => setIndex(position)}
                        className={cn(
                          'h-1.5 rounded-full transition-all duration-200',
                          candidate.id === slide.id
                            ? 'w-4 bg-gray-11'
                            : 'w-1.5 bg-gray-6 hover:bg-gray-8',
                        )}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {invite.dialog}
    </>
  );
}

function SpotlightArt({
  icon: Icon,
  tint,
}: {
  icon: LucideIcon;
  tint: string;
}) {
  return (
    <div
      aria-hidden
      className="relative flex h-20 items-center justify-center overflow-hidden"
      style={{
        backgroundColor: `color-mix(in oklab, ${tint} 10%, var(--gray-1))`,
        backgroundImage: `radial-gradient(color-mix(in oklab, ${tint} 22%, transparent) 1px, transparent 1px)`,
        backgroundSize: '10px 10px',
      }}
    >
      <div
        className="absolute size-28 rounded-full blur-2xl"
        style={{
          backgroundColor: `color-mix(in oklab, ${tint} 28%, transparent)`,
        }}
      />
      <span
        className="relative flex size-11 items-center justify-center rounded-xl border bg-gray-1 shadow-sm"
        style={{ color: tint }}
      >
        <Icon className="size-5" />
      </span>
    </div>
  );
}

const PREVIEW_ALL = import.meta.env.DEV;
const DISMISS_DAYS = 7;
const ROTATE_MS = 6000;
const spotlightDismissal = timedDismissal.create({
  storageKeyPrefix: 'ap-sidebar-spotlight-dismissed',
  durationHours: DISMISS_DAYS * 24,
});
