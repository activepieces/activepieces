import { isNil } from '@activepieces/core-utils'
import { EmailChangeBlockedPlatform, EmailChangeBlockedReason, EmailChangeEligibility, isAppSumoCreditedPlan, isEligibleForSelfServeTrial, LEGACY_STANDARD_PLAN, PlanName, SelfServeTrialState, UserIdentityProvider, UserStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { authenticationService } from '../../../authentication/authentication.service'
import { billingProvider } from '../../../platform/billing-provider'
import { EmailChangeContext, EmailChangeMembership } from './email-change-context'

export const emailChangeEligibility = (log: FastifyBaseLogger) => ({
    async evaluate({ context, fetchTrialFromProvider }: EvaluateParams): Promise<EmailChangeEligibility> {
        const governingPlatform = await authenticationService(log).findGoverningPlatform({ email: context.identity.email })
        const relevantMemberships = context.memberships.filter((membership) =>
            membership.user.status !== UserStatus.INACTIVE || membership.platform.id === governingPlatform?.id,
        )
        const blockers = await Promise.all(relevantMemberships.map((membership) => findBlocker({ membership, identityProvider: context.identity.provider, fetchTrialFromProvider, log })))
        const blockedBy = blockers.filter((blocker): blocker is EmailChangeBlockedPlatform => !isNil(blocker))
        return { allowed: blockedBy.length === 0, blockedBy }
    },
})

async function findBlocker({ membership, identityProvider, fetchTrialFromProvider, log }: FindBlockerParams): Promise<EmailChangeBlockedPlatform | null> {
    const reason = await blockedReason({ membership, identityProvider, fetchTrialFromProvider, log })
    if (isNil(reason)) {
        return null
    }
    return { platformId: membership.platform.id, platformName: membership.platform.name, reason }
}

async function blockedReason({ membership, identityProvider, fetchTrialFromProvider, log }: FindBlockerParams): Promise<EmailChangeBlockedReason | null> {
    const { user, platform } = membership
    if (identityProvider === UserIdentityProvider.JWT || !isNil(user.externalId)) {
        return EmailChangeBlockedReason.MANAGED
    }
    const plan = platform.plan.plan
    if (!isSelfServePlan(plan)) {
        return EmailChangeBlockedReason.ENTERPRISE
    }
    if (isEligibleForSelfServeTrial(plan)) {
        const trial = await billingProvider.get(log).getSelfServeTrialInfo({ platformId: platform.id, bypassCacheAndFetchFromProvider: fetchTrialFromProvider })
        if (trial.state === SelfServeTrialState.ACTIVE) {
            return EmailChangeBlockedReason.ENTERPRISE_TRIAL
        }
    }
    if (isTeamPlan(plan) && platform.ownerId !== user.id) {
        return EmailChangeBlockedReason.TEAM_NOT_OWNER
    }
    return null
}

function isSelfServePlan(plan: string | null | undefined): boolean {
    return isEligibleForSelfServeTrial(plan)
        || isAppSumoCreditedPlan(plan)
        || plan === PlanName.PLUS_CHAT
        || plan === LEGACY_STANDARD_PLAN
}

function isTeamPlan(plan: string | null | undefined): boolean {
    return plan === PlanName.TEAM || plan === PlanName.TEAM_ANNUAL
}

type EvaluateParams = {
    context: EmailChangeContext
    fetchTrialFromProvider: boolean
}

type FindBlockerParams = {
    membership: EmailChangeMembership
    identityProvider: UserIdentityProvider
    fetchTrialFromProvider: boolean
    log: FastifyBaseLogger
}
