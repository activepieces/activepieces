import { isNil } from '@activepieces/core-utils'
import { AppConnectionType, UpgradeCheckConnectionAuthType, UpgradeConnectionsCheck } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { Equal, FindOptionsWhere, MoreThan } from 'typeorm'
import { appConnectionsRepo } from '../../app-connection/app-connection-service/app-connection-service'
import { AppConnectionSchema } from '../../app-connection/app-connection.entity'
import { upgradeCheckHooks } from './upgrade-check-hooks'
import { UpgradeCheckMatch } from './upgrade-check-types'

async function evaluate({ check, platformId, log }: { check: UpgradeConnectionsCheck, platformId: string, log: FastifyBaseLogger }): Promise<UpgradeCheckMatch[]> {
    const connections = await connectionMatches({ check, platformId })
    const includesOAuthApps = isNil(check.authType) || check.authType === UpgradeCheckConnectionAuthType.PLATFORM_OAUTH2
    const oauthApps = includesOAuthApps ? await upgradeCheckHooks.get(log).listOAuthApps({ platformId, pieceName: check.pieceName }) : []
    return [
        ...connections,
        ...oauthApps.map((app) => ({
            subject: { pieceName: app.pieceName },
            detail: `The platform OAuth app for ${app.pieceName}`,
        })),
    ]
}

async function connectionMatches({ check, platformId }: { check: UpgradeConnectionsCheck, platformId: string }): Promise<UpgradeCheckMatch[]> {
    const matches: UpgradeCheckMatch[] = []
    let cursor: string | null = null
    while (true) {
        const page = await appConnectionsRepo().find({
            select: { id: true, displayName: true, type: true, pieceName: true },
            where: pageFilter({ check, platformId, cursor }),
            order: { id: 'ASC' },
            take: BATCH_SIZE,
        })
        matches.push(...page.map((connection) => ({
            subject: { connectionId: connection.id, pieceName: connection.pieceName },
            detail: `Connection "${connection.displayName}" (${connection.type})`,
        })))
        if (page.length < BATCH_SIZE) {
            return matches
        }
        cursor = page[page.length - 1].id
    }
}

function pageFilter({ check, platformId, cursor }: { check: UpgradeConnectionsCheck, platformId: string, cursor: string | null }): FindOptionsWhere<AppConnectionSchema> {
    return {
        platformId: Equal(platformId),
        pieceName: Equal(check.pieceName),
        ...(isNil(check.authType) ? {} : { type: Equal(toConnectionType({ authType: check.authType })) }),
        ...(cursor === null ? {} : { id: MoreThan(cursor) }),
    }
}

function toConnectionType({ authType }: { authType: UpgradeCheckConnectionAuthType }): AppConnectionType {
    const type = Object.values(AppConnectionType).find((candidate) => String(candidate) === String(authType))
    if (isNil(type)) {
        throw new Error(`Unknown connection auth type ${authType}`)
    }
    return type
}

const BATCH_SIZE = 100

export const connectionsCheck = { evaluate }
