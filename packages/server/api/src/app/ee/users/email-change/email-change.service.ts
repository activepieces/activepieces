import { createHash } from 'node:crypto'
import { ActivepiecesError, EmailChangeTooManyCodesErrorParams, ErrorCode, isNil, Result, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { AlertChannel, AuthenticationResponse, CheckEmailChangeAddressRequestBody, ConfirmEmailChangeRequestBody, EmailChangeAddressCheck, EmailChangeAddressRefusal, EmailChangeAddressRefusalReason, EmailChangeEligibility, InvitationStatus, OtpType, RequestEmailChangeCodeRequestBody, UserIdentity } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { nanoid } from 'nanoid'
import { EntityManager } from 'typeorm'
import { authenticationUtils } from '../../../authentication/authentication-utils'
import { emailChangeLock } from '../../../authentication/lib/email-change-lock'
import { zerobounce } from '../../../authentication/lib/zerobounce'
import { otpService } from '../../../authentication/otp/otp-service'
import { userIdentityRepository } from '../../../authentication/user-identity/user-identity-service'
import { repoFactory } from '../../../core/db/repo-factory'
import { transaction } from '../../../core/db/transaction'
import { isUniqueViolation } from '../../../core/db/unique-violation'
import { distributedLock, distributedStore } from '../../../database/redis-connections'
import { userService } from '../../../user/user-service'
import { userInvitationRepo, userInvitationsService } from '../../../user-invitations/user-invitation.service'
import { AlertEntity } from '../../alerts/alerts-entity'
import { AppSumoEntity } from '../../appsumo/appsumo.entity'
import { emailSender } from '../../helper/email/email-sender/email-sender'
import { emailChangeAddress } from './email-change-address'
import { EmailChangeContext, emailChangeContext } from './email-change-context'
import { emailChangeEligibility } from './email-change-eligibility'
import { emailChangeSideEffects } from './email-change-side-effects'

const appSumoRepo = repoFactory(AppSumoEntity)
const alertRepo = repoFactory(AlertEntity)

export const emailChangeService = (log: FastifyBaseLogger) => ({
    async check({ userId }: CheckParams): Promise<EmailChangeEligibility> {
        const context = await emailChangeContext(log).load({ userId })
        return emailChangeEligibility(log).evaluate({ context, fetchTrialFromProvider: true })
    },

    async checkAddress({ userId, body }: CheckAddressParams): Promise<EmailChangeAddressCheck> {
        const context = await emailChangeContext(log).load({ userId })
        await assertEligible({ context, fetchTrialFromProvider: false, log })
        return emailChangeAddress(log).check({
            context,
            address: emailChangeAddress(log).normalize({ address: body.email }),
        })
    },

    async requestCode({ userId, platformId, body }: RequestCodeParams): Promise<void> {
        const address = emailChangeAddress(log).normalize({ address: body.email })
        const context = await emailChangeContext(log).load({ userId })
        await assertChangeIsPossible({ context, address, log })
        await assertAddressIsDeliverable({ address, log })
        await claimCodeAllowance({ identityId: context.identity.id, address })
        const code = await otpService(log).issueEmailChangeCode({ identityId: context.identity.id, address })
        await emailSender(log).send({
            emails: [address],
            platformId,
            templateData: { name: 'email-change-code', vars: { code } },
        })
    },

    async confirm({ userId, platformId, body, ip }: ConfirmParams): Promise<AuthenticationResponse> {
        const address = emailChangeAddress(log).normalize({ address: body.email })
        const { identityId } = await userService(log).getOrThrow({ id: userId })
        const { context, identity, previousEmail } = await switchEmailUnderLock({ identityId, userId, address, code: body.code, log })
        await emailChangeSideEffects(log).onEmailChanged({
            identity,
            previousEmail,
            currentUser: context.currentUser,
            memberships: context.activeMemberships,
            ip,
        })
        const { error: provisionError } = await tryCatch(() => userInvitationsService(log).provisionUserInvitation({ email: identity.email }))
        if (!isNil(provisionError)) {
            log.warn({ error: provisionError, identityId }, '[emailChangeService#confirm] could not attach invitations to the new email')
        }
        return authenticationUtils(log).getProjectAndToken({
            userId,
            platformId,
            projectId: body.projectId ?? null,
        })
    },
})

async function switchEmailUnderLock({ identityId, userId, address, code, log }: SwitchEmailUnderLockParams): Promise<SwitchEmailResult> {
    let switchOutcome: Result<SwitchEmailResult> | undefined
    const { error: lockError } = await tryCatch(() => distributedLock(log).runExclusive({
        key: emailChangeLock.key({ identityId }),
        timeoutInSeconds: emailChangeLock.timeoutInSeconds,
        fn: async () => {
            switchOutcome = await tryCatch(() => switchEmail({ userId, address, code, log }))
        },
    }))
    if (isNil(switchOutcome)) {
        log.warn({ error: lockError, identityId }, '[emailChangeService#confirm] could not take the email change lock')
        throw new ActivepiecesError({ code: ErrorCode.EMAIL_CHANGE_BUSY, params: {} })
    }
    if (!isNil(lockError)) {
        log.warn({ error: lockError, identityId }, '[emailChangeService#confirm] email change lock failed after the switch ran')
    }
    if (switchOutcome.error !== null) {
        throw switchOutcome.error
    }
    return switchOutcome.data
}

async function switchEmail({ userId, address, code, log }: SwitchEmailParams): Promise<SwitchEmailResult> {
    const context = await emailChangeContext(log).load({ userId })
    await assertChangeIsPossible({ context, address, log })
    const codeIsValid = await otpService(log).confirm({
        identityId: context.identity.id,
        type: OtpType.EMAIL_CHANGE,
        value: code,
        address,
    })
    if (!codeIsValid) {
        throw new ActivepiecesError({ code: ErrorCode.INVALID_OTP, params: {} })
    }
    const previousEmail = context.identity.email
    const { error } = await tryCatch(() => transaction((entityManager) => applyChange({ context, address, previousEmail, entityManager, log })))
    if (!isNil(error)) {
        throw isUniqueViolation(error) ? existingUserError({ address }) : error
    }
    const identity = await userIdentityRepository().findOneByOrFail({ id: context.identity.id })
    return { context, identity, previousEmail }
}

async function applyChange({ context, address, previousEmail, entityManager, log }: ApplyChangeParams): Promise<void> {
    const identityId = context.identity.id
    const previousAddress = previousEmail.toLowerCase()
    const platformIds = context.activeMemberships.map((membership) => membership.platform.id)
    await userIdentityRepository(entityManager).update(identityId, { email: address, tokenVersion: nanoid() })
    await otpService(log).invalidateAllForIdentity({ identityId, entityManager })
    await userInvitationRepo(entityManager).createQueryBuilder()
        .delete()
        .where('LOWER("email") = :email', { email: previousAddress })
        .execute()
    await appSumoRepo(entityManager).createQueryBuilder()
        .update()
        .set({ activation_email: address })
        .where('LOWER("activation_email") = :email', { email: previousAddress })
        .execute()
    if (platformIds.length === 0) {
        return
    }
    await userInvitationRepo(entityManager).createQueryBuilder()
        .delete()
        .where('LOWER("email") = :email', { email: address })
        .andWhere('"status" = :status', { status: InvitationStatus.PENDING })
        .andWhere('"platformId" IN (:...platformIds)', { platformIds })
        .execute()
    await alertRepo(entityManager).createQueryBuilder()
        .delete()
        .where('LOWER("receiver") = :email', { email: previousAddress })
        .andWhere('"channel" = :channel', { channel: AlertChannel.EMAIL })
        .andWhere('"projectId" IN (SELECT "projectId" FROM "alert" WHERE LOWER("receiver") = :address AND "channel" = :channel)', { address })
        .andWhere('"projectId" IN (SELECT "id" FROM "project" WHERE "platformId" IN (:...platformIds))', { platformIds })
        .execute()
    await alertRepo(entityManager).createQueryBuilder()
        .update()
        .set({ receiver: address })
        .where('LOWER("receiver") = :email', { email: previousAddress })
        .andWhere('"projectId" IN (SELECT "id" FROM "project" WHERE "platformId" IN (:...platformIds))', { platformIds })
        .execute()
}

async function assertChangeIsPossible({ context, address, log }: AssertChangeIsPossibleParams): Promise<void> {
    await assertEligible({ context, fetchTrialFromProvider: true, log })
    const check = await emailChangeAddress(log).check({ context, address })
    if (!isNil(check.refusal)) {
        throw refusalError({ refusal: check.refusal, address })
    }
}

async function assertEligible({ context, fetchTrialFromProvider, log }: AssertEligibleParams): Promise<void> {
    const eligibility = await emailChangeEligibility(log).evaluate({ context, fetchTrialFromProvider })
    if (!eligibility.allowed) {
        throw new ActivepiecesError({
            code: ErrorCode.EMAIL_CHANGE_NOT_ALLOWED,
            params: { blockedBy: eligibility.blockedBy },
        })
    }
}

async function assertAddressIsDeliverable({ address, log }: AssertAddressIsDeliverableParams): Promise<void> {
    const accepted = await zerobounce.maySignUp({ email: address, log })
    if (!accepted) {
        throw new ActivepiecesError({
            code: ErrorCode.EMAIL_CHANGE_ADDRESS_NOT_ALLOWED,
            params: { reason: EmailChangeAddressRefusalReason.UNDELIVERABLE_OR_THROWAWAY },
        })
    }
}

async function claimCodeAllowance({ identityId, address }: ClaimCodeAllowanceParams): Promise<void> {
    const resendClaimed = await distributedStore.putIfAbsent(resendCooldownKey({ identityId }), '1', RESEND_COOLDOWN_SECONDS)
    if (!resendClaimed) {
        throw tooManyCodesError({ limit: 'RESEND_COOLDOWN' })
    }
    const slotClaimed = await claimFirstFreeAddressSlot({ address, slot: 0 })
    if (!slotClaimed) {
        await distributedStore.delete(resendCooldownKey({ identityId }))
        throw tooManyCodesError({ limit: 'ADDRESS_HOURLY_LIMIT' })
    }
}

async function claimFirstFreeAddressSlot({ address, slot }: ClaimAddressSlotParams): Promise<boolean> {
    if (slot >= MAX_CODES_PER_ADDRESS_PER_HOUR) {
        return false
    }
    const claimed = await distributedStore.putIfAbsent(addressSlotKey({ address, slot }), '1', ADDRESS_WINDOW_SECONDS)
    return claimed || claimFirstFreeAddressSlot({ address, slot: slot + 1 })
}

function refusalError({ refusal, address }: RefusalErrorParams): ActivepiecesError {
    if (refusal.reason === EmailChangeAddressRefusalReason.TAKEN) {
        return existingUserError({ address })
    }
    return new ActivepiecesError({
        code: ErrorCode.EMAIL_CHANGE_ADDRESS_NOT_ALLOWED,
        params: {
            reason: refusal.reason,
            ...spreadIfDefined('platformName', refusal.platformName),
            ...spreadIfDefined('domainToAdd', refusal.domainToAdd),
        },
    })
}

function existingUserError({ address }: ExistingUserErrorParams): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.EXISTING_USER,
        params: { email: address, platformId: null },
    })
}

function tooManyCodesError({ limit }: TooManyCodesErrorParams): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.EMAIL_CHANGE_TOO_MANY_CODES, params: { limit } })
}

function resendCooldownKey({ identityId }: { identityId: string }): string {
    return `email-change-resend:${identityId}`
}

function addressSlotKey({ address, slot }: { address: string, slot: number }): string {
    const digest = createHash('sha256').update(address).digest('hex')
    return `email-change-codes:${digest}:${slot}`
}

const RESEND_COOLDOWN_SECONDS = 60
const ADDRESS_WINDOW_SECONDS = 60 * 60
const MAX_CODES_PER_ADDRESS_PER_HOUR = 3

type CheckParams = {
    userId: string
}

type CheckAddressParams = {
    userId: string
    body: CheckEmailChangeAddressRequestBody
}

type RequestCodeParams = {
    userId: string
    platformId: string
    body: RequestEmailChangeCodeRequestBody
}

type ConfirmParams = {
    userId: string
    platformId: string
    body: ConfirmEmailChangeRequestBody
    ip: string
}

type SwitchEmailUnderLockParams = {
    identityId: string
    userId: string
    address: string
    code: string
    log: FastifyBaseLogger
}

type SwitchEmailParams = {
    userId: string
    address: string
    code: string
    log: FastifyBaseLogger
}

type SwitchEmailResult = {
    context: EmailChangeContext
    identity: UserIdentity
    previousEmail: string
}

type ApplyChangeParams = {
    context: EmailChangeContext
    address: string
    previousEmail: string
    entityManager: EntityManager
    log: FastifyBaseLogger
}

type AssertChangeIsPossibleParams = {
    context: EmailChangeContext
    address: string
    log: FastifyBaseLogger
}

type AssertEligibleParams = {
    context: EmailChangeContext
    fetchTrialFromProvider: boolean
    log: FastifyBaseLogger
}

type AssertAddressIsDeliverableParams = {
    address: string
    log: FastifyBaseLogger
}

type ClaimCodeAllowanceParams = {
    identityId: string
    address: string
}

type ClaimAddressSlotParams = {
    address: string
    slot: number
}

type RefusalErrorParams = {
    refusal: EmailChangeAddressRefusal
    address: string
}

type ExistingUserErrorParams = {
    address: string
}

type TooManyCodesErrorParams = {
    limit: EmailChangeTooManyCodesErrorParams['params']['limit']
}
