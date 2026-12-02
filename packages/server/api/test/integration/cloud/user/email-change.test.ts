import { apId } from '@activepieces/core-utils'
import { DefaultProjectRole, InvitationStatus, InvitationType, OtpType, PlanName, PlatformRole, SsoDomainVerificationRecordType, SsoDomainVerificationStatus, UserIdentityProvider, UserStatus } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { MockInstance } from 'vitest'
import { zerobounce } from '../../../../src/app/authentication/lib/zerobounce'
import { otpService } from '../../../../src/app/authentication/otp/otp-service'
import * as redisConnectionsFile from '../../../../src/app/database/redis-connections'
import { distributedLock, distributedStore } from '../../../../src/app/database/redis-connections'
import * as emailSenderFile from '../../../../src/app/ee/helper/email/email-sender/email-sender'
import { autumnConsole, autumnUtils } from '../../../../src/app/ee/platform/platform-plan/billing-providers/autumn-utils'
import { platformPlanRepo } from '../../../../src/app/ee/platform/platform-plan/platform-plan.service'
import * as emailChangeAddressFile from '../../../../src/app/ee/users/email-change/email-change-address'
import * as applicationEventsFile from '../../../../src/app/helper/application-events'
import { billingProvider } from '../../../../src/app/platform/billing-provider'
import * as userInvitationFile from '../../../../src/app/user-invitations/user-invitation.service'
import { db } from '../../../helpers/db'
import { createMockUser, createMockUserInvitation, mockAndSaveBasicSetup } from '../../../helpers/mocks'
import { createMemberContext, createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const CHECK_URL = '/v1/users/me/email-change/check'
const CHECK_ADDRESS_URL = '/v1/users/me/email-change/check-address'
const REQUEST_CODE_URL = '/v1/users/me/email-change/request-code'
const CONFIRM_URL = '/v1/users/me/email-change/confirm'
const FUTURE = '2099-01-01T00:00:00.000Z'
const PAST = '2020-01-01T00:00:00.000Z'

let app: FastifyInstance
let log: FastifyBaseLogger
let sendSpy: ReturnType<typeof vi.fn<SendEmail>>
let maySignUpSpy: MockInstance<typeof zerobounce.maySignUp>
let trialDates: { startedAt: string, endsAt: string } | Error | null

beforeAll(async () => {
    app = await setupTestEnvironment({ fresh: true })
    log = app.log
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(() => {
    trialDates = null
    sendSpy = vi.fn<SendEmail>().mockResolvedValue(undefined)
    vi.spyOn(emailSenderFile, 'emailSender').mockReturnValue({ send: sendSpy })
    maySignUpSpy = vi.spyOn(zerobounce, 'maySignUp').mockResolvedValue(true)
    vi.spyOn(autumnConsole, 'getCreds').mockResolvedValue({ autumnCustomerId: 'cus_email_change', autumnApiKey: 'am_sk_email_change' })
    vi.spyOn(autumnUtils, 'refreshEntitlements').mockResolvedValue(undefined)
    vi.spyOn(autumnUtils, 'readSelfServeTrialDates').mockImplementation(async () => {
        if (trialDates instanceof Error) {
            throw trialDates
        }
        return trialDates
    })
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('Email change on Cloud', () => {
    describe('who can change', () => {
        it.each([PlanName.FREE, PlanName.PLUS_CHAT, PlanName.APPSUMO, 'standard'])('allows the owner of a %s platform', async (plan) => {
            const ctx = await createContextOnPlan({ plan })

            const response = await ctx.post(CHECK_URL, {})

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json()).toEqual({ allowed: true, blockedBy: [] })
        })

        it.each([PlanName.ENTERPRISE, 'custom_contract'])('blocks a person on a %s platform and names it', async (plan) => {
            const ctx = await createContextOnPlan({ plan })

            const response = await ctx.post(CHECK_URL, {})

            expect(response.json()).toEqual({
                allowed: false,
                blockedBy: [{ platformId: ctx.platform.id, platformName: ctx.platform.name, reason: 'ENTERPRISE' }],
            })
        })

        it('allows the owner of a Team platform and blocks an admin who does not own one', async () => {
            const owner = await createContextOnPlan({ plan: PlanName.TEAM_ANNUAL })
            const member = await createContextOnPlan({ plan: PlanName.FREE })
            const team = await joinPlatform({ identityId: member.userIdentity.id, plan: PlanName.TEAM })

            const asOwner = await owner.post(CHECK_URL, {})
            const asAdmin = await member.post(CHECK_URL, {})

            expect(asOwner.json()).toEqual({ allowed: true, blockedBy: [] })
            expect(asAdmin.json().blockedBy).toEqual([{ platformId: team.platform.id, platformName: team.platform.name, reason: 'TEAM_NOT_OWNER' }])
        })

        it('serves a member whose project role cannot invite', async () => {
            const owner = await createContextOnPlan({ plan: PlanName.FREE })
            const viewer = await createMemberContext(app, owner, { projectRole: DefaultProjectRole.VIEWER })
            const address = freshAddress()

            const checked = await viewer.post(CHECK_URL, {})
            const sent = await viewer.post(REQUEST_CODE_URL, { email: address })
            const confirmed = await confirm({ ctx: viewer, address, code: codeSentTo(address) })

            expect(checked.json()).toEqual({ allowed: true, blockedBy: [] })
            expect(sent.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect(confirmed.statusCode).toBe(StatusCodes.OK)
            expect(await emailOf(viewer)).toBe(address)
        })

        it('blocks an embed user even when an admin cleared the external id', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            await db.update('user_identity', ctx.userIdentity.id, { provider: UserIdentityProvider.JWT })

            const response = await ctx.post(CHECK_URL, {})

            expect(response.json().blockedBy).toEqual([{ platformId: ctx.platform.id, platformName: ctx.platform.name, reason: 'MANAGED' }])
        })

        it('blocks a person managed by an identity provider on another platform', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const managed = await joinPlatform({ identityId: ctx.userIdentity.id, plan: PlanName.FREE, externalId: apId() })

            const response = await ctx.post(CHECK_URL, {})

            expect(response.json().blockedBy).toEqual([{ platformId: managed.platform.id, platformName: managed.platform.name, reason: 'MANAGED' }])
        })

        it('ignores a deactivated membership on a platform that did not verify the domain of the current email', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            await joinPlatform({ identityId: ctx.userIdentity.id, plan: PlanName.ENTERPRISE, status: UserStatus.INACTIVE })

            const response = await ctx.post(CHECK_URL, {})

            expect(response.json()).toEqual({ allowed: true, blockedBy: [] })
        })

        it('is blocked by a deactivated membership on the platform that verified the domain of the current email', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const domain = `corp-${apId().toLowerCase()}.example.com`
            await db.update('user_identity', ctx.userIdentity.id, { email: `person@${domain}` })
            const company = await joinPlatform({ identityId: ctx.userIdentity.id, plan: PlanName.ENTERPRISE, status: UserStatus.INACTIVE, verifiedDomain: domain })

            const response = await ctx.post(CHECK_URL, {})

            expect(response.json().blockedBy).toEqual([{ platformId: company.platform.id, platformName: company.platform.name, reason: 'ENTERPRISE' }])
        })

        it('blocks while a trial runs, allows once it ended, and refuses when the provider cannot be read', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })

            trialDates = { startedAt: PAST, endsAt: FUTURE }
            const running = await ctx.post(CHECK_URL, {})
            trialDates = { startedAt: PAST, endsAt: '2020-01-08T00:00:00.000Z' }
            const ended = await ctx.post(CHECK_URL, {})
            trialDates = new Error('autumn is down')
            const failing = await ctx.post(CHECK_URL, {})

            expect(running.json().blockedBy).toEqual([{ platformId: ctx.platform.id, platformName: ctx.platform.name, reason: 'ENTERPRISE_TRIAL' }])
            expect(ended.json()).toEqual({ allowed: true, blockedBy: [] })
            expect(failing.statusCode).toBe(StatusCodes.INTERNAL_SERVER_ERROR)
        })

        it('checks the new address without reading the trial and refuses the code during a trial', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const address = freshAddress()
            trialDates = { startedAt: PAST, endsAt: FUTURE }

            const typing = await ctx.post(CHECK_ADDRESS_URL, { email: address })
            const sending = await ctx.post(REQUEST_CODE_URL, { email: address })

            expect(typing.json()).toEqual({ valid: true, available: true })
            expect(sending.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(sending.json().params.blockedBy).toEqual([{ platformId: ctx.platform.id, platformName: ctx.platform.name, reason: 'ENTERPRISE_TRIAL' }])
            expect(sendSpy).not.toHaveBeenCalled()
        })
    })

    describe('check the new address', () => {
        it('accepts a free, valid address without asking ZeroBounce', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })

            const response = await ctx.post(CHECK_ADDRESS_URL, { email: `  ${freshAddress().toUpperCase()} ` })

            expect(response.json()).toEqual({ valid: true, available: true })
            expect(maySignUpSpy).not.toHaveBeenCalled()
        })

        it('does not check addresses for a person who cannot change', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.ENTERPRISE })

            const response = await ctx.post(CHECK_ADDRESS_URL, { email: freshAddress() })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(response.json().params.blockedBy).toEqual([{ platformId: ctx.platform.id, platformName: ctx.platform.name, reason: 'ENTERPRISE' }])
        })

        it('reports an invalid format, the current address and an address another account uses', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const other = await createContextOnPlan({ plan: PlanName.FREE })

            const invalid = await ctx.post(CHECK_ADDRESS_URL, { email: 'not-an-email' })
            const same = await ctx.post(CHECK_ADDRESS_URL, { email: ctx.userIdentity.email })
            const taken = await ctx.post(CHECK_ADDRESS_URL, { email: other.userIdentity.email })

            expect(invalid.json()).toEqual({ valid: false, available: false, refusal: { reason: 'INVALID_FORMAT' } })
            expect(same.json().refusal).toEqual({ reason: 'SAME_AS_CURRENT' })
            expect(taken.json()).toEqual({ valid: true, available: false, refusal: { reason: 'TAKEN' } })
        })

        it('refuses an address on a domain that a platform verified when it holds a deactivated membership or an accepted invitation for the person', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const deactivatedDomain = `gone-${apId().toLowerCase()}.example.com`
            const invitedDomain = `invited-${apId().toLowerCase()}.example.com`
            const deactivated = await joinPlatform({ identityId: ctx.userIdentity.id, plan: PlanName.ENTERPRISE, status: UserStatus.INACTIVE, verifiedDomain: deactivatedDomain })
            const invited = await mockAndSaveBasicSetup({ plan: { plan: PlanName.ENTERPRISE, ssoEnabled: true }, platform: verifiedDomainPlatform({ domain: invitedDomain }) })
            const invitedAddress = `me@${invitedDomain}`
            await db.save('user_invitation', createMockUserInvitation({ email: invitedAddress, platformId: invited.mockPlatform.id, type: InvitationType.PLATFORM, platformRole: PlatformRole.MEMBER, status: InvitationStatus.ACCEPTED }))

            const viaMembership = await ctx.post(CHECK_ADDRESS_URL, { email: `me@${deactivatedDomain}` })
            const viaInvitation = await ctx.post(CHECK_ADDRESS_URL, { email: invitedAddress })

            expect(viaMembership.json().refusal).toEqual({ reason: 'PLATFORM_WOULD_GOVERN', platformName: deactivated.platform.name })
            expect(viaInvitation.json().refusal).toEqual({ reason: 'PLATFORM_WOULD_GOVERN', platformName: invited.mockPlatform.name })
        })

        it('refuses an address outside the allowed domains of a Team platform the person owns and names the domain to add', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.TEAM, planOverrides: { ssoEnabled: true }, platform: { enforceAllowedAuthDomains: true, allowedAuthDomains: ['example.com'] } })

            const outside = await ctx.post(CHECK_ADDRESS_URL, { email: 'me@elsewhere.org' })
            const inside = await ctx.post(CHECK_ADDRESS_URL, { email: freshAddress() })

            expect(outside.json().refusal).toEqual({ reason: 'DOMAIN_NOT_ALLOWED', platformName: ctx.platform.name, domainToAdd: 'elsewhere.org' })
            expect(inside.json()).toEqual({ valid: true, available: true })
        })
    })

    describe('send the code', () => {
        it('sends a six digit code to the new address only', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const address = freshAddress()

            const response = await ctx.post(REQUEST_CODE_URL, { email: ` ${address.toUpperCase()} ` })

            expect(response.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect(sendSpy).toHaveBeenCalledTimes(1)
            expect(sendSpy.mock.calls[0][0]).toMatchObject({ emails: [address], platformId: ctx.platform.id, templateData: { name: 'email-change-code' } })
            expect(codeSentTo(address)).toMatch(/^\d{6}$/)
        })

        it('refuses a blocked person, a taken address and a throwaway address, and sends nothing', async () => {
            const blocked = await createContextOnPlan({ plan: PlanName.ENTERPRISE })
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const other = await createContextOnPlan({ plan: PlanName.FREE })

            const blockedResponse = await blocked.post(REQUEST_CODE_URL, { email: freshAddress() })
            const takenResponse = await ctx.post(REQUEST_CODE_URL, { email: other.userIdentity.email })
            maySignUpSpy.mockResolvedValue(false)
            const throwawayResponse = await ctx.post(REQUEST_CODE_URL, { email: freshAddress() })

            expect(blockedResponse.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(blockedResponse.json().code).toBe('EMAIL_CHANGE_NOT_ALLOWED')
            expect(blockedResponse.json().params.blockedBy[0]).toMatchObject({ platformId: blocked.platform.id, reason: 'ENTERPRISE' })
            expect(takenResponse.statusCode).toBe(StatusCodes.CONFLICT)
            expect(takenResponse.json().code).toBe('EXISTING_USER')
            expect(throwawayResponse.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(throwawayResponse.json().code).toBe('EMAIL_CHANGE_ADDRESS_NOT_ALLOWED')
            expect(throwawayResponse.json().params.reason).toBe('UNDELIVERABLE_OR_THROWAWAY')
            expect(sendSpy).not.toHaveBeenCalled()
        })

        it('lets the person send a code to another address right after a throwaway address is refused', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })

            maySignUpSpy.mockResolvedValueOnce(false)
            const throwawayResponse = await ctx.post(REQUEST_CODE_URL, { email: freshAddress() })
            const keptResponse = await ctx.post(REQUEST_CODE_URL, { email: freshAddress() })

            expect(throwawayResponse.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect(keptResponse.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect(sendSpy).toHaveBeenCalledTimes(1)
        })

        it('limits resends per person and codes per address, and a refused address does not hold up another one', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const address = freshAddress()

            const first = await ctx.post(REQUEST_CODE_URL, { email: address })
            const tooSoon = await ctx.post(REQUEST_CODE_URL, { email: address })
            await distributedStore.delete(resendCooldownKey(ctx.userIdentity.id))
            const second = await ctx.post(REQUEST_CODE_URL, { email: address })
            await distributedStore.delete(resendCooldownKey(ctx.userIdentity.id))
            const third = await ctx.post(REQUEST_CODE_URL, { email: address })
            await distributedStore.delete(resendCooldownKey(ctx.userIdentity.id))
            const fourth = await ctx.post(REQUEST_CODE_URL, { email: address })
            const otherAddress = await ctx.post(REQUEST_CODE_URL, { email: freshAddress() })

            expect([first, second, third].map((response) => response.statusCode)).toEqual([StatusCodes.NO_CONTENT, StatusCodes.NO_CONTENT, StatusCodes.NO_CONTENT])
            expect(tooSoon.statusCode).toBe(StatusCodes.TOO_MANY_REQUESTS)
            expect(tooSoon.json()).toMatchObject({ code: 'EMAIL_CHANGE_TOO_MANY_CODES', params: { limit: 'RESEND_COOLDOWN' } })
            expect(fourth.statusCode).toBe(StatusCodes.TOO_MANY_REQUESTS)
            expect(fourth.json()).toMatchObject({ code: 'EMAIL_CHANGE_TOO_MANY_CODES', params: { limit: 'ADDRESS_HOURLY_LIMIT' } })
            expect(otherAddress.statusCode).toBe(StatusCodes.NO_CONTENT)
            expect(sendSpy).toHaveBeenCalledTimes(4)
        })
    })

    describe('the code', () => {
        it('only confirms the address it was sent to', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const sentTo = freshAddress()
            await ctx.post(REQUEST_CODE_URL, { email: sentTo })

            const response = await confirm({ ctx, address: freshAddress(), code: codeSentTo(sentTo) })

            expect(response.statusCode).toBe(StatusCodes.GONE)
            expect(response.json().code).toBe('INVALID_OTP')
            expect(await emailOf(ctx)).toBe(ctx.userIdentity.email)
        })

        it('is replaced by a resend, so the earlier code stops working', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const address = freshAddress()
            await ctx.post(REQUEST_CODE_URL, { email: address })
            const firstCode = codeSentTo(address)
            await distributedStore.delete(resendCooldownKey(ctx.userIdentity.id))
            await ctx.post(REQUEST_CODE_URL, { email: address })
            const secondCode = codeSentTo(address)

            const withFirst = await confirm({ ctx, address, code: firstCode })
            const withSecond = await confirm({ ctx, address, code: secondCode })

            expect(firstCode).not.toBe(secondCode)
            expect(withFirst.statusCode).toBe(StatusCodes.GONE)
            expect(withSecond.statusCode).toBe(StatusCodes.OK)
        })

        it('sends no reset email to the old address when the email changes while the reset is waiting', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const oldEmail = ctx.userIdentity.email

            let pending: Promise<void> = Promise.resolve()
            await distributedLock(log).runExclusive({
                key: lockKey(ctx),
                timeoutInSeconds: 15,
                fn: async () => {
                    pending = otpService(log).createAndSend({ platformId: ctx.platform.id, email: oldEmail, type: OtpType.PASSWORD_RESET })
                    await new Promise((resolve) => setTimeout(resolve, 600))
                    await db.update('user_identity', ctx.userIdentity.id, { email: freshAddress() })
                },
            })
            const reset = await pending

            expect(reset).toBeUndefined()
            expect(sendSpy.mock.calls.filter(([args]) => args.emails.includes(oldEmail))).toHaveLength(0)
        })

        it('stops accepting a code after five wrong tries', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const address = freshAddress()
            await ctx.post(REQUEST_CODE_URL, { email: address })
            const code = codeSentTo(address)
            const wrongCode = code === '000000' ? '111111' : '000000'

            for (let attempt = 0; attempt < 5; attempt++) {
                await confirm({ ctx, address, code: wrongCode })
            }
            const response = await confirm({ ctx, address, code })

            expect(response.statusCode).toBe(StatusCodes.GONE)
            expect(response.json().code).toBe('INVALID_OTP')
            expect(await emailOf(ctx)).toBe(ctx.userIdentity.email)
        })

        it('stops answering confirms after 10 tries in 10 minutes', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const address = freshAddress()
            const statusCodes: number[] = []

            for (let attempt = 0; attempt <= 10; attempt++) {
                statusCodes.push((await confirm({ ctx, address, code: '000000' })).statusCode)
            }

            expect(statusCodes.slice(0, 10).every((statusCode) => statusCode !== StatusCodes.TOO_MANY_REQUESTS)).toBe(true)
            expect(statusCodes[10]).toBe(StatusCodes.TOO_MANY_REQUESTS)
        })
    })

    describe('confirm', () => {
        it('switches the email, signs out other sessions, keeps this one and moves every copy of the old address', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const oldEmail = ctx.userIdentity.email
            const address = freshAddress()
            const otherPlatform = await mockAndSaveBasicSetup({ plan: { plan: PlanName.FREE } })
            await db.save('appsumo', { uuid: apId(), plan_id: 'appsumo_tier1', activation_email: oldEmail.toUpperCase() })
            await db.save('alert', { id: apId(), created: new Date().toISOString(), updated: new Date().toISOString(), projectId: ctx.project.id, channel: 'EMAIL', receiver: oldEmail })
            await db.save('user_invitation', [
                createMockUserInvitation({ email: oldEmail, platformId: otherPlatform.mockPlatform.id, type: InvitationType.PLATFORM, platformRole: PlatformRole.MEMBER, status: InvitationStatus.PENDING }),
                createMockUserInvitation({ email: address, platformId: ctx.platform.id, type: InvitationType.PLATFORM, platformRole: PlatformRole.MEMBER, status: InvitationStatus.PENDING }),
            ])
            const acceptedElsewhere = await mockAndSaveBasicSetup({ plan: { plan: PlanName.FREE } })
            await db.save('user_invitation', createMockUserInvitation({ email: address, platformId: acceptedElsewhere.mockPlatform.id, type: InvitationType.PLATFORM, platformRole: PlatformRole.MEMBER, status: InvitationStatus.ACCEPTED }))
            const resetCode = await requestResetCode({ ctx, email: oldEmail })
            const updateCustomerEmail = vi.fn().mockResolvedValue(undefined)
            const realGet = billingProvider.get
            vi.spyOn(billingProvider, 'get').mockImplementation((requestLog) => ({ ...realGet(requestLog), updateCustomerEmail }))
            await ctx.post(REQUEST_CODE_URL, { email: address })

            const response = await confirm({ ctx, address, code: codeSentTo(address) })

            expect(response.statusCode).toBe(StatusCodes.OK)
            const body = response.json()
            expect(body.email).toBe(address)
            expect(body.projectId).toBe(ctx.project.id)
            expect(await emailOf(ctx)).toBe(address)
            expect((await ctx.get(`/v1/users/${ctx.user.id}`)).statusCode).toBe(StatusCodes.FORBIDDEN)
            const withNewToken = await app.inject({ method: 'GET', url: `/api/v1/users/${ctx.user.id}`, headers: { authorization: `Bearer ${body.token}` } })
            expect(withNewToken.statusCode).toBe(StatusCodes.OK)
            expect(await otpService(log).confirm({ identityId: ctx.userIdentity.id, type: OtpType.PASSWORD_RESET, value: resetCode })).toBe(false)
            expect((await db.findBy<{ activation_email: string }>('appsumo', { activation_email: address }))).toHaveLength(1)
            expect((await db.findBy<{ receiver: string }>('alert', { projectId: ctx.project.id }))[0].receiver).toBe(address)
            expect(await db.findBy('user_invitation', { email: oldEmail })).toHaveLength(0)
            expect(await db.findBy('user_invitation', { email: address, platformId: ctx.platform.id })).toHaveLength(0)
            expect(await db.findBy('user', { identityId: ctx.userIdentity.id, platformId: acceptedElsewhere.mockPlatform.id })).toHaveLength(1)
            expect(updateCustomerEmail).toHaveBeenCalledWith({ platformId: ctx.platform.id, previousEmail: oldEmail, email: address })
            expect(sendSpy.mock.calls.find(([args]) => args.templateData.name === 'email-changed')?.[0]).toMatchObject({ emails: [oldEmail], platformId: ctx.platform.id })
        })

        it('switches the email for a member with no project', async () => {
            const owner = await createContextOnPlan({ plan: PlanName.FREE })
            const member = await createMemberContext(app, owner, { projectRole: DefaultProjectRole.VIEWER })
            const memberships = await db.findBy<{ id: string }>('project_member', { userId: member.user.id })
            await db.delete('project_member', memberships.map((membership) => membership.id))
            const address = freshAddress()
            await member.post(REQUEST_CODE_URL, { email: address })

            const response = await member.post(CONFIRM_URL, { email: address, code: codeSentTo(address) })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().projectId).toBeNull()
            expect(await emailOf(member)).toBe(address)
        })

        it('still switches and notifies the old address when the billing email update fails', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const oldEmail = ctx.userIdentity.email
            const address = freshAddress()
            const realGet = billingProvider.get
            vi.spyOn(billingProvider, 'get').mockImplementation((requestLog) => ({
                ...realGet(requestLog),
                updateCustomerEmail: async () => {
                    throw new Error('console unavailable')
                },
            }))
            await ctx.post(REQUEST_CODE_URL, { email: address })

            const response = await confirm({ ctx, address, code: codeSentTo(address) })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(await emailOf(ctx)).toBe(address)
            expect(sendSpy.mock.calls.find(([args]) => args.templateData.name === 'email-changed')?.[0]).toMatchObject({ emails: [oldEmail] })
        })

        it('still switches and notifies the old address when attaching invitations fails', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const oldEmail = ctx.userIdentity.email
            const address = freshAddress()
            const realInvitations = userInvitationFile.userInvitationsService
            vi.spyOn(userInvitationFile, 'userInvitationsService').mockImplementation((requestLog) => ({
                ...realInvitations(requestLog),
                provisionUserInvitation: async () => {
                    throw new Error('provisioning failed')
                },
            }))
            await ctx.post(REQUEST_CODE_URL, { email: address })

            const response = await confirm({ ctx, address, code: codeSentTo(address) })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().email).toBe(address)
            expect(await emailOf(ctx)).toBe(address)
            expect(sendSpy.mock.calls.find(([args]) => args.templateData.name === 'email-changed')?.[0]).toMatchObject({ emails: [oldEmail] })
        })

        it('answers busy only when the lock cannot be taken, and keeps a finished switch when the lock fails afterwards', async () => {
            const busy = await createContextOnPlan({ plan: PlanName.FREE })
            const released = await createContextOnPlan({ plan: PlanName.FREE })
            const busyAddress = freshAddress()
            const releasedAddress = freshAddress()
            await busy.post(REQUEST_CODE_URL, { email: busyAddress })
            await released.post(REQUEST_CODE_URL, { email: releasedAddress })
            const realLock = redisConnectionsFile.distributedLock
            const lockSpy = vi.spyOn(redisConnectionsFile, 'distributedLock')

            lockSpy.mockImplementation((requestLog) => ({
                ...realLock(requestLog),
                runExclusive: async (params) => {
                    if (params.key === lockKey(busy)) {
                        throw new Error('lock taken')
                    }
                    return realLock(requestLog).runExclusive(params)
                },
            }))
            const busyResponse = await confirm({ ctx: busy, address: busyAddress, code: codeSentTo(busyAddress) })
            lockSpy.mockImplementation((requestLog) => ({
                ...realLock(requestLog),
                runExclusive: async (params) => {
                    if (params.key !== lockKey(released)) {
                        return realLock(requestLog).runExclusive(params)
                    }
                    await params.fn()
                    throw new Error('lock release failed')
                },
            }))
            const releasedResponse = await confirm({ ctx: released, address: releasedAddress, code: codeSentTo(releasedAddress) })

            expect(busyResponse.statusCode).toBe(StatusCodes.CONFLICT)
            expect(busyResponse.json().code).toBe('EMAIL_CHANGE_BUSY')
            expect(await emailOf(busy)).toBe(busy.userIdentity.email)
            expect(releasedResponse.statusCode).toBe(StatusCodes.OK)
            expect(releasedResponse.json().email).toBe(releasedAddress)
            expect(await emailOf(released)).toBe(releasedAddress)
        })

        it('refuses when the person became blocked between the code and the confirm', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const address = freshAddress()
            await ctx.post(REQUEST_CODE_URL, { email: address })
            await platformPlanRepo().update({ platformId: ctx.platform.id }, { plan: PlanName.ENTERPRISE })

            const response = await confirm({ ctx, address, code: codeSentTo(address) })

            expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(await emailOf(ctx)).toBe(ctx.userIdentity.email)
        })

        it('gives the address to the first person to confirm and refuses the second even when the second got past the earlier checks', async () => {
            const first = await createContextOnPlan({ plan: PlanName.FREE })
            const second = await createContextOnPlan({ plan: PlanName.FREE })
            const address = freshAddress()
            await first.post(REQUEST_CODE_URL, { email: address })
            const firstCode = codeSentTo(address)
            await second.post(REQUEST_CODE_URL, { email: address })
            const secondCode = codeSentTo(address)

            const firstResponse = await confirm({ ctx: first, address, code: firstCode })
            const realAddress = emailChangeAddressFile.emailChangeAddress
            vi.spyOn(emailChangeAddressFile, 'emailChangeAddress').mockImplementation((requestLog) => ({
                ...realAddress(requestLog),
                check: async () => ({ valid: true, available: true }),
            }))
            const secondResponse = await confirm({ ctx: second, address, code: secondCode })

            expect(firstResponse.statusCode).toBe(StatusCodes.OK)
            expect(secondResponse.statusCode).toBe(StatusCodes.CONFLICT)
            expect(secondResponse.json().code).toBe('EXISTING_USER')
            expect(await emailOf(second)).toBe(second.userIdentity.email)
        })

        it('keeps one alert when a project already alerts both the old and the new address', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const oldEmail = ctx.userIdentity.email
            const address = freshAddress()
            const now = new Date().toISOString()
            await db.save('alert', [
                { id: apId(), created: now, updated: now, projectId: ctx.project.id, channel: 'EMAIL', receiver: oldEmail },
                { id: apId(), created: now, updated: now, projectId: ctx.project.id, channel: 'EMAIL', receiver: address },
            ])
            await ctx.post(REQUEST_CODE_URL, { email: address })

            const response = await confirm({ ctx, address, code: codeSentTo(address) })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect((await db.findBy<{ receiver: string }>('alert', { projectId: ctx.project.id })).map((alert) => alert.receiver)).toEqual([address])
        })

        it('leaves a platform that deactivated the person untouched: its alerts, its pending invitations and its audit log', async () => {
            const ctx = await createContextOnPlan({ plan: PlanName.FREE })
            const oldEmail = ctx.userIdentity.email
            const address = freshAddress()
            const former = await mockAndSaveBasicSetup({ plan: { plan: PlanName.FREE } })
            await db.save('user', createMockUser({ identityId: ctx.userIdentity.id, platformId: former.mockPlatform.id, platformRole: PlatformRole.MEMBER, status: UserStatus.INACTIVE }))
            await db.save('alert', { id: apId(), created: new Date().toISOString(), updated: new Date().toISOString(), projectId: former.mockProject.id, channel: 'EMAIL', receiver: oldEmail })
            await db.save('user_invitation', createMockUserInvitation({ email: address, platformId: former.mockPlatform.id, type: InvitationType.PLATFORM, platformRole: PlatformRole.MEMBER, status: InvitationStatus.PENDING }))
            const sendUserEvent = vi.fn()
            const realApplicationEvents = applicationEventsFile.applicationEvents
            vi.spyOn(applicationEventsFile, 'applicationEvents').mockImplementation((requestLog) => ({ ...realApplicationEvents(requestLog), sendUserEvent }))
            await ctx.post(REQUEST_CODE_URL, { email: address })

            const response = await confirm({ ctx, address, code: codeSentTo(address) })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect((await db.findBy<{ receiver: string }>('alert', { projectId: former.mockProject.id }))[0].receiver).toBe(oldEmail)
            expect(await db.findBy('user_invitation', { email: address, platformId: former.mockPlatform.id })).toHaveLength(1)
            expect(sendUserEvent.mock.calls.map(([target]) => target.platformId)).toEqual([ctx.platform.id])
        })
    })
})

async function createContextOnPlan({ plan, planOverrides, platform }: CreateContextOnPlanParams): Promise<TestContext> {
    return createTestContext(app, { plan: { plan, ...planOverrides }, platform })
}

async function joinPlatform({ identityId, plan, status = UserStatus.ACTIVE, externalId, verifiedDomain }: JoinPlatformParams) {
    const setup = await mockAndSaveBasicSetup({
        plan: { plan, ...(verifiedDomain ? { ssoEnabled: true } : {}) },
        platform: verifiedDomain ? verifiedDomainPlatform({ domain: verifiedDomain }) : undefined,
    })
    const user = createMockUser({ identityId, platformId: setup.mockPlatform.id, platformRole: PlatformRole.ADMIN, status, externalId })
    await db.save('user', user)
    return { platform: setup.mockPlatform, user }
}

function verifiedDomainPlatform({ domain }: { domain: string }) {
    return {
        ssoDomain: domain,
        ssoDomainVerification: {
            status: SsoDomainVerificationStatus.VERIFIED,
            record: { type: SsoDomainVerificationRecordType.TXT, name: `_activepieces-verify.${domain}`, value: 'activepieces-verify=test' },
            createdAt: new Date().toISOString(),
        },
    }
}

function confirm({ ctx, address, code }: { ctx: TestContext, address: string, code: string }) {
    return ctx.post(CONFIRM_URL, { email: address, code, projectId: ctx.project.id })
}

async function emailOf(ctx: TestContext): Promise<string> {
    const identity = await db.findOneByOrFail<{ email: string }>('user_identity', { id: ctx.userIdentity.id })
    return identity.email
}

async function requestResetCode({ ctx, email }: { ctx: TestContext, email: string }): Promise<string> {
    await otpService(log).createAndSend({ platformId: ctx.platform.id, email, type: OtpType.PASSWORD_RESET })
    const call = sendSpy.mock.calls.find(([args]) => args.templateData.name === 'reset-password' && args.emails.includes(email))
    const setupLink = call?.[0].templateData.name === 'reset-password' ? call[0].templateData.vars.setupLink : ''
    return new URL(setupLink).searchParams.get('otpcode') ?? ''
}

function codeSentTo(address: string): string {
    const call = [...sendSpy.mock.calls].reverse().find(([args]) => args.templateData.name === 'email-change-code' && args.emails.includes(address))
    return call?.[0].templateData.name === 'email-change-code' ? call[0].templateData.vars.code : ''
}

function lockKey(ctx: TestContext): string {
    return `email-change-${ctx.userIdentity.id}`
}

function resendCooldownKey(identityId: string): string {
    return `email-change-resend:${identityId}`
}

function freshAddress(): string {
    return `new-${apId().toLowerCase()}@example.com`
}

type SendEmail = emailSenderFile.EmailSender['send']

type CreateContextOnPlanParams = {
    plan: string
    planOverrides?: Record<string, unknown>
    platform?: Record<string, unknown>
}

type JoinPlatformParams = {
    identityId: string
    plan: string
    status?: UserStatus
    externalId?: string
    verifiedDomain?: string
}

