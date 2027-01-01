import { ActivepiecesError, apId, assertEqual, assertNotNullOrUndefined, ErrorCode, isNil, ProjectRole, RoleType, SeekPage, spreadIfDefined, tryCatch, unique } from '@activepieces/core-utils'
import { ApEdition, DEFAULT_BRAND_LOGOS, INVITATION_EXPIRY_SECONDS, InvitationStatus, InvitationType, PlatformRole, RemoveProjectFromInvitationResponse, TelemetryEventName, UserInvitation, UserInvitationPreview, UserInvitationWithLink } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { JsonWebTokenError } from 'jsonwebtoken'
import { EntityManager, In, IsNull, ObjectLiteral, SelectQueryBuilder } from 'typeorm'
import { userIdentityService } from '../authentication/user-identity/user-identity-service'
import { repoFactory } from '../core/db/repo-factory'
import { smtpEmailSender } from '../ee/helper/email/email-sender/smtp-email-sender'
import { emailService } from '../ee/helper/email/email-service'
import { projectMemberService } from '../ee/projects/project-members/project-member.service'
import { projectRoleRepo, projectRoleService } from '../ee/projects/project-role/project-role.service'
import { domainHelper } from '../helper/domain-helper'
import { JwtAudience, jwtUtils } from '../helper/jwt-utils'
import { likePattern } from '../helper/like-pattern'
import { buildPaginator } from '../helper/pagination/build-paginator'
import { paginationHelper } from '../helper/pagination/pagination-utils'
import { rejectedPromiseHandler } from '../helper/promise-handler'
import { system } from '../helper/system/system'
import { telemetry } from '../helper/telemetry.utils'
import { platformRepo, platformService } from '../platform/platform.service'
import { ProjectEntity } from '../project/project-entity'
import { userService } from '../user/user-service'
import { resumePageHooks } from '../waitpoints/resume-page-hooks'
import { userInvitationHooks } from './user-invitation-hooks'
import { UserInvitationEntity } from './user-invitation.entity'

export const userInvitationRepo = repoFactory(UserInvitationEntity)
const repo = userInvitationRepo
const projectRepo = repoFactory(ProjectEntity)

export const userInvitationsService = (log: FastifyBaseLogger) => ({
    async getOneByInvitationTokenOrThrow(invitationToken: string): Promise<UserInvitation> {
        const key = await jwtUtils.getJwtSecret()
        const { data: decodedToken, error } = await tryCatch(() => jwtUtils.decodeAndVerify<UserInvitationToken>({
            jwt: invitationToken,
            key,
            audience: JwtAudience.USER_INVITATION,
        }))
        if (error instanceof JsonWebTokenError) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityType: 'UserInvitation',
                },
            })
        }
        if (isNil(decodedToken)) {
            throw error
        }
        const invitation = await repo().findOneBy({
            id: decodedToken.id,
        })
        if (isNil(invitation)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: {
                    entityId: `id=${decodedToken.id}`,
                    entityType: 'UserInvitation',
                },
            })
        }
        return invitation
    },
    async getPreviewByInvitationToken(invitationToken: string): Promise<UserInvitationPreview> {
        const invitation = await this.getOneByInvitationTokenOrThrow(invitationToken)
        const platform = await platformService(log).getOneOrThrow(invitation.platformId)
        const theme = await resumePageHooks.get(log).getTheme({ platformId: invitation.platformId })
        const memberCount = await userService(log).countActiveByPlatformId({ platformId: invitation.platformId })
        return {
            email: invitation.email,
            platformName: platform.name,
            platformLogoUrl: theme.logos.logoIconUrl === DEFAULT_BRAND_LOGOS.logoIconUrl ? null : theme.logos.logoIconUrl,
            memberCount,
            status: invitation.status,
        }
    },
    async provisionUserInvitation({ email }: ProvisionUserInvitationParams): Promise<void> {
        const invitations = await repo().createQueryBuilder('user_invitation')
            .where('LOWER("user_invitation"."email") = :email', { email: email.toLowerCase().trim() })
            .andWhere({
                status: InvitationStatus.ACCEPTED,
            })
            .getMany()

        if (invitations.length === 0) return

        const identity = await userIdentityService(log).getIdentityByEmail(email)
        if (isNil(identity)) return

        log.info({ count: invitations.length }, '[provisionUserInvitation] list invitations')
        const context = await loadProvisioningContext({ invitations, log })
        for (const invitation of invitations) {
            log.info({ invitation }, '[provisionUserInvitation] provision')
            const { user, created } = await userService(log).getOrCreateWithProject({
                identity,
                platformId: invitation.platformId,
            })
            switch (invitation.type) {
                case InvitationType.PLATFORM: {
                    assertNotNullOrUndefined(invitation.platformRole, 'platformRole')
                    if (!isNil(invitation.projectId) && !isNil(invitation.projectRoleId)) {
                        await addToInvitedProject({ invitation, userId: user.id, log, context, failsWithoutProjectRoles: false })
                    }
                    if (context.ownerIdByPlatformId.get(invitation.platformId) !== user.id) {
                        await userService(log).update({
                            id: user.id,
                            platformId: invitation.platformId,
                            platformRole: invitation.platformRole,
                        })
                    }
                    break
                }
                case InvitationType.PROJECT: {
                    await addToInvitedProject({ invitation, userId: user.id, log, context, failsWithoutProjectRoles: true })
                    break
                }
            }
            await deleteIfUnchanged({ invitation })
            if (created) {
                rejectedPromiseHandler(userInvitationHooks.get(log).onInvitedUserJoined({ platformId: invitation.platformId, invitationId: invitation.id, inviteeEmail: identity.email }), log)
            }
        }
    },
    async detachProjectFromPlatformInvites({ projectId, entityManager }: DetachProjectFromPlatformInvitesParams): Promise<void> {
        await repo(entityManager).update({ type: InvitationType.PLATFORM, projectId }, { projectId: null, projectRoleId: null })
    },
    async removeProjectFromPlatformInvite({ id, platformId, projectId }: RemoveProjectFromPlatformInviteParams): Promise<RemoveProjectFromInvitationResponse> {
        if (system.getEdition() !== ApEdition.COMMUNITY) {
            const deleted = await repo().createQueryBuilder()
                .delete()
                .where('"id" = :id AND "platformId" = :platformId AND "type" = :type AND "platformRole" = :platformRole AND "projectId" = :projectId', {
                    id,
                    platformId,
                    type: InvitationType.PLATFORM,
                    platformRole: PlatformRole.MEMBER,
                    projectId,
                })
                .andWhere('EXISTS (SELECT 1 FROM "platform" WHERE "platform"."id" = :platformId AND "platform"."autoCreatePersonalProjects" = false)')
                .andWhere('EXISTS (SELECT 1 FROM "platform_plan" WHERE "platform_plan"."platformId" = :platformId AND "platform_plan"."projectRolesEnabled" = true)')
                .andWhere('NOT EXISTS (SELECT 1 FROM "project" "default_project" WHERE "default_project"."platformId" = :platformId AND "default_project"."isDefault" = true AND "default_project"."deleted" IS NULL)')
                .returning('id')
                .execute()
            if (rowsOf(deleted).length > 0) {
                return { revoked: true, invitation: null }
            }
        }
        const cleared = await repo().createQueryBuilder()
            .update()
            .set({ projectId: null, projectRoleId: null, updated: () => '"updated"' })
            .where('"id" = :id AND "platformId" = :platformId AND "type" = :type AND "projectId" = :projectId', {
                id,
                platformId,
                type: InvitationType.PLATFORM,
                projectId,
            })
            .returning('*')
            .execute()
        const [clearedRow] = rowsOf(cleared)
        if (!isNil(clearedRow)) {
            return { revoked: false, invitation: { ...repo().create(clearedRow), projectRole: null } }
        }
        const invitation = await this.getOneOrThrow({ id, platformId })
        if (invitation.type !== InvitationType.PLATFORM) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: {
                    message: 'Only a platform invitation can have its project removed',
                },
            })
        }
        return { revoked: false, invitation }
    },
    async detachProjectRoleFromPlatformInvites({ projectRoleId, entityManager }: DetachProjectRoleFromPlatformInvitesParams): Promise<void> {
        await repo(entityManager).update({ type: InvitationType.PLATFORM, projectRoleId }, { projectId: null, projectRoleId: null })
    },
    async createInvitationRecord({
        email,
        platformId,
        projectId,
        type,
        projectRoleId,
        platformRole,
        status,
        entityManager,
    }: CreateInvitationRecordParams): Promise<UserInvitation> {
        const normalizedEmail = email.toLowerCase().trim()
        const invitedProject = await claimInvitedProject({ email: normalizedEmail, platformId, projectId, type, entityManager })
        const record = {
            status,
            type,
            email: normalizedEmail,
            platformId,
            projectRoleId: invitedProject.keepsProject ? projectRoleId : null,
            platformRole: type === InvitationType.PROJECT ? null : platformRole,
            projectId: invitedProject.keepsProject ? projectId : null,
        }
        switch (type) {
            case InvitationType.PLATFORM: {
                const replaced = await replacePlatformInvites({ email: normalizedEmail, platformId, entityManager })
                const resentStatus = replaced.wasAccepted ? InvitationStatus.ACCEPTED : status
                if (replaced.existed) {
                    await repo(entityManager).createQueryBuilder()
                        .update()
                        .set({
                            ...record,
                            status: () => 'CASE WHEN "status" = :acceptedStatus THEN :acceptedStatus ELSE :resentStatus END',
                            updated: dayjs().toISOString(),
                        })
                        .setParameters({ acceptedStatus: InvitationStatus.ACCEPTED, resentStatus })
                        .where({ id: replaced.id })
                        .execute()
                }
                else {
                    await repo(entityManager).save({
                        id: replaced.id,
                        ...record,
                        status: resentStatus,
                        updated: dayjs().toISOString(),
                    })
                }
                return this.getOneOrThrow({ id: replaced.id, platformId, entityManager })
            }
            case InvitationType.PROJECT: {
                const id = apId()
                await repo(entityManager).upsert({ id, ...record }, ['email', 'platformId', 'projectId'])
                return this.getOneOrThrow({ id, platformId, entityManager })
            }
        }
    },
    async finalizeInvitation({
        userInvitation,
        invitationExpirySeconds,
        resent,
    }: FinalizeInvitationParams): Promise<UserInvitationWithLink> {
        if (userInvitation.status === InvitationStatus.ACCEPTED) {
            const { registered } = await this.accept({
                invitationId: userInvitation.id,
                platformId: userInvitation.platformId,
            })
            if (resent && !registered) {
                return enrichWithInvitationLink(userInvitation, invitationExpirySeconds, log)
            }
            if (smtpEmailSender(log).isSmtpConfigured()) {
                await emailService(log).sendProjectMemberAdded({
                    userInvitation,
                })
            }
            return { ...userInvitation, addedNow: registered }
        }
        return enrichWithInvitationLink(userInvitation, invitationExpirySeconds, log)
    },
    async wouldAddNewUser({ email, platformId }: { email: string, platformId: string }): Promise<boolean> {
        const identity = await userIdentityService(log).getIdentityByEmail(email)
        if (isNil(identity)) {
            return true
        }
        const existingUser = await userService(log).getOneByIdentityAndPlatform({ identityId: identity.id, platformId })
        return isNil(existingUser)
    },
    async countReservedSeats({ platformId, entityManager }: CountReservedSeatsParams): Promise<number> {
        const query = repo(entityManager)
            .createQueryBuilder('invitation')
            .select('COUNT(DISTINCT LOWER(invitation.email))', 'count')
        const result = await invitationsHoldingSeats(query, platformId)
            .andWhere(EMAIL_IS_NOT_ALREADY_A_PLATFORM_USER)
            .getRawOne<{ count: string }>()
        return Number(result?.count ?? 0)
    },
    async lockPendingInvites({ platformId, entityManager }: CountReservedSeatsParams): Promise<void> {
        await invitationsHoldingSeats(repo(entityManager).createQueryBuilder('invitation').select('invitation.id'), platformId)
            .setLock('pessimistic_write')
            .getMany()
    },
    async revokeNewestInvitedBetween({ platformId, from, to, limit, entityManager }: RevokeNewestInvitedBetweenParams): Promise<number> {
        const rows: { revoked: string }[] = await entityManager.query(`
            WITH newest_emails AS (
                SELECT LOWER(invitation.email) AS email
                FROM user_invitation invitation
                WHERE invitation."platformId" = $1
                AND invitation.status = ANY($2)
                AND invitation.updated > $3
                AND ${EMAIL_IS_NOT_ALREADY_A_PLATFORM_USER}
                GROUP BY LOWER(invitation.email)
                HAVING MIN(invitation.created) >= $4
                AND MIN(invitation.created) <= $5
                ORDER BY MIN(invitation.created) DESC
                LIMIT $6
            ), deleted AS (
                DELETE FROM user_invitation invitation
                WHERE invitation."platformId" = $1
                AND invitation.status = ANY($2)
                AND invitation.updated > $3
                AND LOWER(invitation.email) IN (SELECT email FROM newest_emails)
                RETURNING LOWER(invitation.email) AS email
            )
            SELECT COUNT(DISTINCT email) AS revoked FROM deleted
        `, [platformId, SEAT_HOLDING_STATUSES, getInvitationExpiryCutoff(), from, to, limit])
        return Number(rows[0]?.revoked ?? 0)
    },
    async countAdditionalSeatsNeeded({
        email,
        platformId,
        entityManager,
    }: CountAdditionalSeatsNeededParams): Promise<number> {
        const addsNewUser = await this.wouldAddNewUser({ email, platformId })
        if (!addsNewUser) {
            return 0
        }
        const alreadyReserved = await invitationsHoldingSeats(repo(entityManager).createQueryBuilder('invitation'), platformId)
            .andWhere('LOWER(invitation.email) = :email', { email: email.toLowerCase().trim() })
            .getExists()
        return alreadyReserved ? 0 : 1
    },
    async list(params: ListUserParams): Promise<SeekPage<UserInvitation>> {
        const decodedCursor = paginationHelper.decodeCursor(params.cursor ?? null)
        const paginator = buildPaginator({
            entity: UserInvitationEntity,
            query: {
                limit: params.limit,
                order: 'ASC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const queryBuilder = repo().createQueryBuilder('user_invitation')
            .where({
                platformId: params.platformId,
                ...spreadIfDefined('projectId', params.projectId),
                ...spreadIfDefined('status', params.status),
                ...spreadIfDefined('type', params.type),
            })
        if (params.search) {
            queryBuilder.andWhere('user_invitation.email ILIKE :search', { search: likePattern(params.search) })
        }
        const { data, cursor } = await paginator.paginate(queryBuilder)
        const enrichedData = await Promise.all(data.map(async (invitation) => {
            return {
                projectRole: !isNil(invitation.projectRoleId) ? await projectRoleService.getOneOrThrowById({
                    id: invitation.projectRoleId,
                }) : null,
                ...invitation,
            }
        }))
        return paginationHelper.createPage<UserInvitation>(await Promise.all(enrichedData), cursor)
    },
    async withProjectRoles(invitations: UserInvitation[]): Promise<UserInvitation[]> {
        const roleIds = invitations.map((invitation) => invitation.projectRoleId).filter((id): id is string => !isNil(id))
        const platformIds = unique(invitations.map((invitation) => invitation.platformId))
        const roles = roleIds.length > 0 ? await projectRoleRepo().findBy([
            { id: In(roleIds), platformId: In(platformIds) },
            { id: In(roleIds), type: RoleType.DEFAULT },
        ]) : []
        return invitations.map((invitation) => {
            if (isNil(invitation.projectRoleId)) {
                return { ...invitation, projectRole: null }
            }
            const projectRole = roles.find((role) => role.id === invitation.projectRoleId)
            if (isNil(projectRole)) {
                throw new ActivepiecesError({
                    code: ErrorCode.ENTITY_NOT_FOUND,
                    params: { entityType: 'project_role', entityId: invitation.projectRoleId, message: 'Project Role by id not found' },
                })
            }
            return { ...invitation, projectRole }
        })
    },
    async delete({ id, platformId }: PlatformAndIdParams): Promise<void> {
        const invitation = await this.getOneOrThrow({ id, platformId })
        await repo().delete({
            id: invitation.id,
            platformId,
        })
    },
    async getOneOrThrow({ id, platformId, entityManager }: PlatformAndIdParams): Promise<UserInvitation> {
        const invitation = await repo(entityManager).findOne({
            where: {
                id,
                platformId,
            },
        })
        if (isNil(invitation)) {
            throw invitationNotFound(id)
        }
        return invitation
    },
    async accept({ invitationId, platformId }: AcceptParams): Promise<AcceptResult> {
        const invitation = await this.getOneOrThrow({ id: invitationId, platformId })
        const firstAcceptance = await acceptIfPending({ id: invitation.id, platformId })
        if (firstAcceptance) {
            rejectedPromiseHandler(telemetry(log).trackPlatform({
                platformId,
                event: {
                    name: TelemetryEventName.INVITE_ACCEPTED,
                    payload: {
                        platformId,
                        type: invitation.type === InvitationType.PLATFORM ? 'platform' : 'project',
                    },
                },
            }), log)
        }
        const identity = await userIdentityService(log).getIdentityByEmail(invitation.email)
        if (isNil(identity)) {
            return { registered: false, firstAcceptance }
        }
        await this.provisionUserInvitation({
            email: invitation.email,
        })
        return { registered: true, firstAcceptance }
    },
    async getAcceptedAdminOrOperatorInviteRole({ email, platformId, entityManager }: GetAcceptedAdminOrOperatorInviteRoleParams): Promise<PlatformRole | null> {
        const latestInvitation = await repo(entityManager).createQueryBuilder('user_invitation')
            .where('LOWER("user_invitation"."email") = :email', { email: email.toLowerCase().trim() })
            .andWhere({
                platformId,
                type: InvitationType.PLATFORM,
                status: InvitationStatus.ACCEPTED,
            })
            .orderBy('"user_invitation"."updated"', 'DESC')
            .limit(1)
            .getOne()
        const latestRole = latestInvitation?.platformRole
        return latestRole === PlatformRole.ADMIN || latestRole === PlatformRole.OPERATOR ? latestRole : null
    },
    async deleteAcceptedPlatformInvites({ email, platformId }: DeleteAcceptedPlatformInvitesParams): Promise<void> {
        await repo().createQueryBuilder()
            .delete()
            .where('LOWER("email") = :email', { email: email.toLowerCase().trim() })
            .andWhere({ platformId, type: InvitationType.PLATFORM, status: InvitationStatus.ACCEPTED })
            .execute()
    },
    async hasAnyAcceptedInvitationsForEmail({ email }: { email: string }): Promise<boolean> {
        const count = await repo().createQueryBuilder('user_invitation')
            .where('LOWER("user_invitation"."email") = :email', { email: email.toLowerCase().trim() })
            .andWhere({ status: InvitationStatus.ACCEPTED })
            .getCount()
        return count > 0
    },
    async hasAnyAcceptedInvitations({
        email,
        platformId,
    }: HasAnyAcceptedInvitationsParams): Promise<boolean> {
        const invitations = await repo().createQueryBuilder().where({
            platformId,
            status: InvitationStatus.ACCEPTED,
        }).andWhere('LOWER(user_invitation.email) = :email', { email: email.toLowerCase().trim() })
            .getMany()
        return invitations.length > 0
    },
    async getByEmailAndPlatformIdOrThrow({
        email,
        platformId,
        projectId,
    }: GetOneByPlatformIdAndEmailParams): Promise<UserInvitation | null> {
        return repo().findOneBy({
            email,
            platformId,
            projectId: isNil(projectId) ? IsNull() : projectId,
        })
    },
})

export function getInvitationExpiryCutoff(): string {
    return dayjs().subtract(INVITATION_EXPIRY_SECONDS, 'seconds').toISOString()
}

function invitationsHoldingSeats<T extends ObjectLiteral>(query: SelectQueryBuilder<T>, platformId: string): SelectQueryBuilder<T> {
    return query
        .where('invitation.platformId = :platformId', { platformId })
        .andWhere('invitation.status IN (:...statuses)', { statuses: SEAT_HOLDING_STATUSES })
        .andWhere('invitation.updated > :expiryCutoff', { expiryCutoff: getInvitationExpiryCutoff() })
}

const SEAT_HOLDING_STATUSES = [InvitationStatus.PENDING, InvitationStatus.ACCEPTED]

export const EMAIL_IS_NOT_ALREADY_A_PLATFORM_USER = `NOT EXISTS (
    SELECT 1
    FROM user_identity identity
    INNER JOIN "user" existing_user
        ON existing_user."identityId" = identity.id
        AND existing_user."platformId" = invitation."platformId"
    WHERE LOWER(identity.email) = LOWER(invitation.email)
)`

async function replacePlatformInvites({ email, platformId, entityManager }: ReplacePlatformInvitesParams): Promise<ReplacedPlatformInvite> {
    const invitations = await repo(entityManager).find({
        where: { type: InvitationType.PLATFORM, email, platformId },
        order: { created: 'DESC' },
        lock: { mode: 'pessimistic_write' },
    })
    const [latest, ...duplicates] = invitations
    if (duplicates.length > 0) {
        await repo(entityManager).delete(duplicates.map((invitation) => invitation.id))
    }
    return {
        id: latest?.id ?? apId(),
        existed: !isNil(latest),
        wasAccepted: invitations.some((invitation) => invitation.status === InvitationStatus.ACCEPTED),
    }
}

async function deleteIfUnchanged({ invitation }: { invitation: UserInvitation }): Promise<void> {
    await repo().delete({
        id: invitation.id,
        status: invitation.status,
        platformRole: isNil(invitation.platformRole) ? IsNull() : invitation.platformRole,
        projectId: isNil(invitation.projectId) ? IsNull() : invitation.projectId,
        projectRoleId: isNil(invitation.projectRoleId) ? IsNull() : invitation.projectRoleId,
    })
}

async function acceptIfPending({ id, platformId }: { id: string, platformId: string }): Promise<boolean> {
    const accepted = await repo().createQueryBuilder()
        .update()
        .set({ status: InvitationStatus.ACCEPTED })
        .where('"id" = :id AND "platformId" = :platformId AND "status" = :pending', { id, platformId, pending: InvitationStatus.PENDING })
        .returning('id')
        .execute()
    return rowsOf(accepted).length > 0
}

function invitationNotFound(id: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: {
            entityId: `id=${id}`,
            entityType: 'UserInvitation',
        },
    })
}

function rowsOf(result: { raw: unknown }): ObjectLiteral[] {
    return Array.isArray(result.raw) ? result.raw : []
}

async function loadProvisioningContext({ invitations, log }: LoadProvisioningContextParams): Promise<ProvisioningContext> {
    const withProject = invitations.filter((invitation) => !isNil(invitation.projectId) && !isNil(invitation.projectRoleId))
    const projectRoleIds = unique(withProject.map((invitation) => invitation.projectRoleId).filter((id): id is string => !isNil(id)))
    const projectIds = unique(withProject.map((invitation) => invitation.projectId).filter((id): id is string => !isNil(id)))
    const platformIds = unique(withProject.map((invitation) => invitation.platformId))
    const invitedPlatformIds = unique(invitations.map((invitation) => invitation.platformId))
    const [projectRoles, liveProjects, platforms, invitedPlatforms] = await Promise.all([
        projectRoleIds.length === 0 ? [] : projectRoleRepo().findBy([
            { id: In(projectRoleIds), platformId: In(platformIds) },
            { id: In(projectRoleIds), type: RoleType.DEFAULT },
        ]),
        projectIds.length === 0 ? [] : projectRepo().findBy({ id: In(projectIds), platformId: In(platformIds) }),
        Promise.all(platformIds.map((platformId) => platformService(log).getOneWithPlanOrThrow(platformId))),
        platformRepo().findBy({ id: In(invitedPlatformIds) }),
    ])
    return {
        projectRoleById: new Map(projectRoles.map((projectRole) => [projectRole.id, projectRole])),
        liveProjectPlatformIdById: new Map(liveProjects.map((project) => [project.id, project.platformId])),
        projectRolesEnabledByPlatformId: new Map(platforms.map((platform) => [platform.id, platform.plan.projectRolesEnabled])),
        ownerIdByPlatformId: new Map(invitedPlatforms.map((platform) => [platform.id, platform.ownerId])),
    }
}

async function addToInvitedProject({ invitation, userId, log, context, failsWithoutProjectRoles }: AddToInvitedProjectParams): Promise<void> {
    const { projectId, projectRoleId } = invitation
    assertNotNullOrUndefined(projectId, 'projectId')
    assertNotNullOrUndefined(projectRoleId, 'projectRoleId')
    const projectRolesEnabled = context.projectRolesEnabledByPlatformId.get(invitation.platformId) === true
    if (!projectRolesEnabled && !failsWithoutProjectRoles) {
        return
    }
    assertEqual(projectRolesEnabled, true, 'Project roles are not enabled', 'PROJECT_ROLES_NOT_ENABLED')
    const projectRole = context.projectRoleById.get(projectRoleId)
    if (isNil(projectRole) || !isRoleOfPlatform({ projectRole, platformId: invitation.platformId })) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { entityType: 'project_role', entityId: projectRoleId },
        })
    }
    if (context.liveProjectPlatformIdById.get(projectId) !== invitation.platformId) {
        return
    }
    await projectMemberService(log).upsert({
        projectId,
        userId,
        projectRoleName: projectRole.name,
    })
}

function isRoleOfPlatform({ projectRole, platformId }: { projectRole: ProjectRole, platformId: string }): boolean {
    return projectRole.type === RoleType.DEFAULT || projectRole.platformId === platformId
}

async function claimInvitedProject({ email, platformId, projectId, type, entityManager }: ClaimInvitedProjectParams): Promise<{ keepsProject: boolean }> {
    if (isNil(projectId)) {
        return { keepsProject: true }
    }
    switch (type) {
        case InvitationType.PROJECT: {
            await repo(entityManager).update(
                { type: InvitationType.PLATFORM, email, platformId, projectId },
                { projectId: null, projectRoleId: null },
            )
            return { keepsProject: true }
        }
        case InvitationType.PLATFORM: {
            await repo(entityManager).delete({ type: InvitationType.PROJECT, email, platformId, projectId, status: InvitationStatus.PENDING })
            const coveredByAcceptedProjectInvite = await repo(entityManager).existsBy({ type: InvitationType.PROJECT, email, platformId, projectId })
            return { keepsProject: !coveredByAcceptedProjectInvite }
        }
    }
}

async function generateInvitationLink(userInvitation: UserInvitation, expireyInSeconds: number): Promise<string> {
    const token = await jwtUtils.sign({
        payload: {
            id: userInvitation.id,
        },
        expiresInSeconds: expireyInSeconds,
        key: await jwtUtils.getJwtSecret(),
        audience: JwtAudience.USER_INVITATION,
    })

    return domainHelper.getPublicUrl({
        path: `invitation?token=${token}&email=${encodeURIComponent(userInvitation.email)}`,
    })
}
const enrichWithInvitationLink = async (userInvitation: UserInvitation, expireyInSeconds: number, log: FastifyBaseLogger) => {
    const invitationLink = await generateInvitationLink(userInvitation, expireyInSeconds)
    if (!smtpEmailSender(log).isSmtpConfigured()) {
        return {
            ...userInvitation,
            link: invitationLink,
        }
    }
    await emailService(log).sendInvitation({
        userInvitation,
        invitationLink,
    })
    return userInvitation
}
type ReplacedPlatformInvite = {
    id: string
    existed: boolean
    wasAccepted: boolean
}

type ReplacePlatformInvitesParams = {
    email: string
    platformId: string
    entityManager?: EntityManager
}

type DetachProjectFromPlatformInvitesParams = {
    projectId: string
    entityManager: EntityManager
}

type DetachProjectRoleFromPlatformInvitesParams = {
    projectRoleId: string
    entityManager: EntityManager
}

type LoadProvisioningContextParams = {
    invitations: UserInvitation[]
    log: FastifyBaseLogger
}

type ProvisioningContext = {
    projectRoleById: Map<string, ProjectRole>
    liveProjectPlatformIdById: Map<string, string>
    projectRolesEnabledByPlatformId: Map<string, boolean>
    ownerIdByPlatformId: Map<string, string>
}

type AddToInvitedProjectParams = {
    invitation: UserInvitation
    userId: string
    log: FastifyBaseLogger
    context: ProvisioningContext
    failsWithoutProjectRoles: boolean
}

type ListUserParams = {
    platformId: string
    type: InvitationType
    projectId: string | null
    status?: InvitationStatus
    search?: string
    limit: number
    cursor: string | null
}

type HasAnyAcceptedInvitationsParams = {
    email: string
    platformId: string
}
type ProvisionUserInvitationParams = {
    email: string
}

type PlatformAndIdParams = {
    id: string
    platformId: string
    entityManager?: EntityManager
}

type RemoveProjectFromPlatformInviteParams = {
    id: string
    platformId: string
    projectId: string
}
export type UserInvitationToken = {
    id: string
}

type AcceptParams = {
    invitationId: string
    platformId: string
}

type AcceptResult = {
    registered: boolean
    firstAcceptance: boolean
}

export type CreateInvitationRecordParams = {
    email: string
    platformId: string
    platformRole: PlatformRole | null
    projectId: string | null
    status: InvitationStatus
    type: InvitationType
    projectRoleId: string | null
    entityManager?: EntityManager
}

export type FinalizeInvitationParams = {
    userInvitation: UserInvitation
    invitationExpirySeconds: number
    resent: boolean
}

export type CountAdditionalSeatsNeededParams = {
    email: string
    platformId: string
    entityManager?: EntityManager
}

export type CountReservedSeatsParams = {
    platformId: string
    entityManager?: EntityManager
}

type RevokeNewestInvitedBetweenParams = {
    platformId: string
    from: string
    to: string
    limit: number
    entityManager: EntityManager
}

type GetOneByPlatformIdAndEmailParams = {
    email: string
    platformId: string
    projectId: string | null
}

type DeleteAcceptedPlatformInvitesParams = {
    email: string
    platformId: string
}

type GetAcceptedAdminOrOperatorInviteRoleParams = {
    email: string
    platformId: string
    entityManager?: EntityManager
}

type ClaimInvitedProjectParams = {
    email: string
    platformId: string
    projectId: string | null
    type: InvitationType
    entityManager?: EntityManager
}
