import { isNil, tryCatch } from '@activepieces/core-utils'
import { ApplicationEventName, User, UserIdentity } from '@activepieces/shared'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { FastifyBaseLogger } from 'fastify'
import { authenticationUtils } from '../../../authentication/authentication-utils'
import { applicationEvents } from '../../../helper/application-events'
import { telemetry } from '../../../helper/telemetry.utils'
import { billingProvider } from '../../../platform/billing-provider'
import { emailSender } from '../../helper/email/email-sender/email-sender'
import { EmailChangeMembership } from './email-change-context'

dayjs.extend(utc)

export const emailChangeSideEffects = (log: FastifyBaseLogger) => ({
    async onEmailChanged({ identity, previousEmail, currentUser, memberships, ip }: OnEmailChangedParams): Promise<void> {
        resubscribeToNewsletter({ identity, log }).catch((error) => {
            log.warn({ error, identityId: identity.id }, '[emailChangeSideEffects#onEmailChanged] newsletter resubscribe failed')
        })
        const tasks: SideEffectTask[] = [
            { name: 'billing', run: () => updateBillingEmails({ identity, previousEmail, memberships, log }) },
            { name: 'audit', run: async () => sendAuditEvents({ identity, previousEmail, memberships, ip, log }) },
            { name: 'telemetry', run: () => identifyInTelemetry({ identity, currentUser, log }) },
            { name: 'notice', run: () => notifyPreviousAddress({ identity, previousEmail, currentUser, log }) },
        ]
        await Promise.all(tasks.map(async (task) => {
            const { error } = await tryCatch(task.run)
            if (!isNil(error)) {
                log.warn({ error, identityId: identity.id, task: task.name }, '[emailChangeSideEffects#onEmailChanged] side effect failed')
            }
        }))
    },
})

async function updateBillingEmails({ identity, previousEmail, memberships, log }: UpdateBillingEmailsParams): Promise<void> {
    const ownedPlatforms = memberships.filter((membership) => membership.platform.ownerId === membership.user.id)
    await Promise.all(ownedPlatforms.map((membership) => billingProvider.get(log).updateCustomerEmail({
        platformId: membership.platform.id,
        previousEmail,
        email: identity.email,
    })))
}

function sendAuditEvents({ identity, previousEmail, memberships, ip, log }: SendAuditEventsParams): void {
    memberships.forEach((membership) => {
        applicationEvents(log).sendUserEvent({
            platformId: membership.platform.id,
            userId: membership.user.id,
            ip,
        }, {
            action: ApplicationEventName.USER_EMAIL_CHANGED,
            data: { previousEmail, newEmail: identity.email },
        })
    })
}

async function identifyInTelemetry({ identity, currentUser, log }: IdentifyInTelemetryParams): Promise<void> {
    if (isNil(currentUser.platformId)) {
        return
    }
    await telemetry(log).identify({ identity, platformId: currentUser.platformId, user: currentUser })
}

async function resubscribeToNewsletter({ identity, log }: ResubscribeToNewsletterParams): Promise<void> {
    if (!identity.newsLetter) {
        return
    }
    await authenticationUtils(log).saveNewsLetterSubscriber(identity)
}

async function notifyPreviousAddress({ identity, previousEmail, currentUser, log }: NotifyPreviousAddressParams): Promise<void> {
    await emailSender(log).send({
        emails: [previousEmail],
        platformId: currentUser.platformId ?? undefined,
        templateData: {
            name: 'email-changed',
            vars: {
                firstName: identity.firstName,
                previousEmail,
                newEmail: identity.email,
                changedAt: dayjs().utc().format('MMM D, YYYY [at] HH:mm [UTC]'),
                supportUrl: SUPPORT_MAIL_HREF,
            },
        },
    })
}

const SUPPORT_MAIL_HREF = `mailto:support@activepieces.com?subject=${encodeURIComponent('My sign-in email was changed')}`

type SideEffectTask = {
    name: string
    run: () => Promise<void>
}

type OnEmailChangedParams = {
    identity: UserIdentity
    previousEmail: string
    currentUser: User
    memberships: EmailChangeMembership[]
    ip: string
}

type UpdateBillingEmailsParams = {
    identity: UserIdentity
    previousEmail: string
    memberships: EmailChangeMembership[]
    log: FastifyBaseLogger
}

type SendAuditEventsParams = {
    identity: UserIdentity
    previousEmail: string
    memberships: EmailChangeMembership[]
    ip: string
    log: FastifyBaseLogger
}

type IdentifyInTelemetryParams = {
    identity: UserIdentity
    currentUser: User
    log: FastifyBaseLogger
}

type ResubscribeToNewsletterParams = {
    identity: UserIdentity
    log: FastifyBaseLogger
}

type NotifyPreviousAddressParams = {
    identity: UserIdentity
    previousEmail: string
    currentUser: User
    log: FastifyBaseLogger
}
