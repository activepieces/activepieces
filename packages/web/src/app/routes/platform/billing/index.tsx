import { isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  PlanName,
  PlatformBillingInformation,
  SelfServeTrialState,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowUpRight, ExternalLink, RefreshCw } from 'lucide-react';
import React, { useState } from 'react';
import { toast } from 'sonner';

import {
  AdminPage,
  AdminPageHeader,
  AdminSection,
  adminSurface,
} from '@/app/components/admin';
import { BillingPageShell } from '@/app/components/billing-page-shell';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  CurrentSubscriptionCard,
  CreditsCard,
  CreditsInfoDialog,
  AutoRechargeCard,
  CancelSubscriptionDialog,
  KeepPlanDialog,
  planSelectorUtils,
  LicenseKey,
  UsersCard,
  FeatureUsageCards,
  featureUsageMetrics,
  ProjectsUsageTable,
  billingMutations,
  billingUtils,
  SelfServeTrialBillingStatus,
  useCancelSubscriptionGuard,
  billingDialogHooks,
} from '@/features/billing';
import { InviteRewardBillingLink } from '@/features/members';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

export function BillingPlanTab() {
  return (
    <BillingPageShell lockTitle={t('Unlock billing')}>
      {({ platform, info }) => (
        <AdminPage>
          <AdminPageHeader>
            <BillingRefreshButton />
          </AdminPageHeader>
          <PlanTab platform={platform} info={info} />
        </AdminPage>
      )}
    </BillingPageShell>
  );
}

function BillingRefreshButton() {
  const { mutate: refreshBilling, isPending: isRefreshing } =
    billingMutations.useRefreshSubscription();

  return (
    <Button
      {...adminControl(AdminControl.BILLING_REFRESH_RUN)}
      variant="outline"
      loading={isRefreshing}
      onClick={() =>
        refreshBilling(undefined, {
          onSuccess: () => toast.success(t('Billing information refreshed')),
        })
      }
    >
      <RefreshCw className="size-4" />
      {t('Refresh')}
    </Button>
  );
}

function PlanTab({ platform, info }: PlanTabProps) {
  const { openDialog } = billingDialogHooks.useManagePlanDialogStore();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isCommunity = edition === ApEdition.COMMUNITY;
  const { mutate: redirectToPortalSession, isPending: isOpeningPortal } =
    billingMutations.usePortalLink();
  const [isKeepPlanOpen, setIsKeepPlanOpen] = useState(false);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const { cancelWithSeatCheck, deactivateUsersDialog } =
    useCancelSubscriptionGuard();

  const isCloud = edition === ApEdition.CLOUD;

  const isPaid = billingUtils.isPaidPlan(info.plan.plan);
  const { creditsFeature, appSumoCreditsFeature, seatsFeature } = info;
  const isAppSumoCredits =
    isNil(creditsFeature) && !isNil(appSumoCreditsFeature);
  const displayedCreditsFeature = creditsFeature ?? appSumoCreditsFeature;
  const appSumoAiCreditsTotal =
    (info.usage.appSumoAiCreditsUsed ?? 0) +
    (info.usage.appSumoAiCreditsRemaining ?? 0);
  const autoRechargeNote = isAppSumoCredits
    ? t('Auto recharge your AI credits — {remaining} of {total} left.', {
        remaining: (info.usage.appSumoAiCreditsRemaining ?? 0).toLocaleString(),
        total: appSumoAiCreditsTotal.toLocaleString(),
      })
    : undefined;
  const isComped = isPaid && isNil(info.trialEndsAt) && !info.hasPaymentMethod;
  const isCompedLifetimePlan =
    info.plan.plan === PlanName.APPSUMO ||
    info.plan.plan === PlanName.FREE_LEGACY;
  const hasLicenseKey = !isNil(platform.plan.licenseKey);
  const isTrialKeySection = isCloud && !hasLicenseKey;
  const planLimitMetrics = featureUsageMetrics(
    info,
    isNil(seatsFeature) ? ['credits'] : ['credits', 'users'],
  );
  const licenseKeyCopy = licenseKeySectionCopy({
    hasLicenseKey,
    isCloud,
    trialRunning: platform.selfServeTrial?.state === SelfServeTrialState.ACTIVE,
  });

  return (
    <div className="flex w-full flex-col gap-6">
      {info.billingUnavailable && (
        <Alert variant="warning">
          <AlertDescription>
            {t(
              'Our billing service is temporarily unavailable, so plan and credit details may be out of date. Your flows keep running — we are working on a fix.',
            )}
          </AlertDescription>
        </Alert>
      )}
      <SelfServeTrialBillingStatus />
      <div className="flex flex-col gap-6">
        {!isCommunity && (
          <BillingSection
            title={t('Current subscription')}
            description={
              <div className="flex flex-col gap-2">
                <span>
                  {t('Your current plan is {plan}.', {
                    plan: info.autumnPlanName ?? t('Free'),
                  })}{' '}
                  {t(
                    'Upgrade anytime to get more credits and unlock features.',
                  )}
                </span>
                <LinkButton
                  {...adminControl(AdminControl.BILLING_PLANS_OPEN)}
                  onClick={openDialog}
                >
                  {t('Explore plans')}
                </LinkButton>
              </div>
            }
          >
            <CurrentSubscriptionCard info={info} onExplorePlans={openDialog} />
            <SubscriptionScheduleNotice info={info} />
          </BillingSection>
        )}

        {!isCommunity && <Separator />}

        {!isCommunity && (
          <BillingSection
            title={t('Credits')}
            description={
              <div className="flex flex-col gap-2">
                <span>
                  {t(
                    'Credits are what you spend to run flows, AI steps, and chat. See how they add up and how to get more.',
                  )}
                </span>
                <CreditsInfoDialog />
              </div>
            }
          >
            <CreditsCard
              info={info}
              className={adminSurface.card}
              footerExtra={<InviteRewardBillingLink />}
            />
            {isPaid &&
              isNil(info.trialEndsAt) &&
              !isNil(displayedCreditsFeature) && (
                <AutoRechargeCard
                  feature={displayedCreditsFeature}
                  hasCard={info.hasPaymentMethod}
                  note={autoRechargeNote}
                  className={adminSurface.card}
                />
              )}
          </BillingSection>
        )}

        {!isCommunity && !isNil(seatsFeature) && (
          <>
            <Separator />
            <BillingSection
              title={t('Seats')}
              description={t(
                'How many members can join your organization. New seats are available immediately.',
              )}
            >
              <UsersCard
                info={info}
                feature={seatsFeature}
                className={adminSurface.card}
              />
            </BillingSection>
          </>
        )}

        {!isCommunity && planLimitMetrics.length > 0 && (
          <>
            <Separator />
            <BillingSection
              title={t('Plan limits')}
              description={t(
                'What your plan includes beyond credits and seats. Figures can be a few minutes behind.',
              )}
            >
              <FeatureUsageCards
                metrics={planLimitMetrics}
                cardClassName={adminSurface.card}
              />
            </BillingSection>
          </>
        )}

        {isPaid && !isComped && (
          <>
            <Separator />
            <BillingSection
              title={t('Manage subscription')}
              description={t(
                'Update your payment method, review your past invoices, cancel your subscription.',
              )}
            >
              <div className="flex flex-col items-center gap-3">
                {info.hasPaymentMethod && (
                  <Button
                    {...adminControl(AdminControl.BILLING_STRIPE_PORTAL_LINK)}
                    variant="outline"
                    className="w-full"
                    loading={isOpeningPortal}
                    onClick={() => redirectToPortalSession()}
                  >
                    {t('Manage subscription in Stripe')}
                    <ExternalLink className="size-3.5" />
                  </Button>
                )}
                {!isCompedLifetimePlan &&
                  (isNil(info.cancelAt) ? (
                    <Button
                      {...adminControl(
                        AdminControl.BILLING_CANCEL_SUBSCRIPTION_OPEN,
                      )}
                      variant="link"
                      className="text-danger-11 hover:text-danger-11"
                      onClick={() => setIsCancelOpen(true)}
                    >
                      {t('Cancel subscription')}
                    </Button>
                  ) : (
                    <Button
                      {...adminControl(AdminControl.BILLING_KEEP_PLAN_OPEN)}
                      variant="default"
                      className="w-full"
                      onClick={() => setIsKeepPlanOpen(true)}
                    >
                      {t('Keep current plan')}
                    </Button>
                  ))}
              </div>
            </BillingSection>
          </>
        )}

        {!isNil(licenseKeyCopy) && (
          <>
            <Separator />
            <BillingSection
              title={licenseKeyCopy.title}
              description={licenseKeyCopy.description}
            >
              <LicenseKey
                platform={platform}
                isSelfHosted={edition === ApEdition.ENTERPRISE}
                isTrialKey={isTrialKeySection}
              />
            </BillingSection>
          </>
        )}
        {!isCommunity && (
          <>
            <Separator />
            <AdminSection>
              <ProjectsUsageTable
                platformId={platform.id}
                frameClassName={adminSurface.listFrame}
              />
            </AdminSection>
          </>
        )}
      </div>
      {deactivateUsersDialog}
      <CancelSubscriptionDialog
        open={isCancelOpen}
        onOpenChange={setIsCancelOpen}
        title={t('We are sorry to see you go')}
        confirmText={t('Cancel subscription')}
        warning={planSelectorUtils.dropToFreeWarning(info.additionalSeats)}
        onConfirm={cancelWithSeatCheck}
      />
      <KeepPlanDialog
        open={isKeepPlanOpen}
        onOpenChange={setIsKeepPlanOpen}
        info={info}
      />
    </div>
  );
}

function licenseKeySectionCopy({
  hasLicenseKey,
  isCloud,
  trialRunning,
}: {
  hasLicenseKey: boolean;
  isCloud: boolean;
  trialRunning: boolean;
}): { title: string; description: string } | null {
  if (hasLicenseKey) {
    return {
      title: t('License key'),
      description: t(
        'Your custom plan is active. Enter a new license key here if we sent you an updated one.',
      ),
    };
  }
  if (isCloud) {
    if (trialRunning) {
      return null;
    }
    return {
      title: t('Trial key'),
      description: t('Got a trial key from our team? Activate it here.'),
    };
  }
  return {
    title: t('Have a custom plan?'),
    description: t(
      'For custom enterprise plans, activate it with the license key we sent you. If you subscribed here, you can ignore this.',
    ),
  };
}

const BillingSection = ({
  title,
  description,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <section className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_400px] md:gap-20">
    <div className="flex flex-col gap-1">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="text-sm text-gray-11">{description}</div>
    </div>
    <div className="flex flex-col gap-3">{children}</div>
  </section>
);

const SubscriptionScheduleNotice = ({
  info,
}: {
  info: PlatformBillingInformation;
}) => {
  if (isNil(info.cancelAt)) {
    return null;
  }
  const date = dayjsCancelDate(info.cancelAt);
  return (
    <span className="text-sm text-gray-11">
      {!isNil(info.scheduledPlanName)
        ? t('Switches to {plan} on {date}', {
            plan: info.scheduledPlanName,
            date,
          })
        : t('Subscription will end on {date}', { date })}
    </span>
  );
};

function dayjsCancelDate(cancelAt: string): string {
  return billingUtils.formatDate(cancelAt);
}

const LinkButton = ({ children, ...props }: React.ComponentProps<'button'>) => (
  <button
    type="button"
    {...props}
    className="inline-flex w-fit items-center gap-1 text-sm font-medium text-accent-11 hover:underline"
  >
    {children}
    <ArrowUpRight className="size-3.5" />
  </button>
);

type PlanTabProps = {
  platform: ReturnType<typeof platformHooks.useCurrentPlatform>['platform'];
  info: PlatformBillingInformation;
};
