import { AppConnectionScope } from '@activepieces/shared'
import { FindOptionsWhere, ObjectLiteral } from 'typeorm'
import { appConnectionService } from '../../../app-connection/app-connection-service/app-connection-service'
import { repoFactory } from '../../../core/db/repo-factory'
import { ApiKeyEntity } from '../../../ee/api-keys/api-key-entity'
import { OAuthAppEntity } from '../../../ee/oauth-apps/oauth-app.entity'
import { SigningKeyEntity } from '../../../ee/signing-key/signing-key-entity'
import { EventDestinationEntity } from '../../../event-destinations/event-destinations.entity'
import { AdminChangeTemplate, DescribeInput, kit } from './admin-change-kit'

const { k, text, row, group, summary, value } = kit

async function ownedBy<T extends ObjectLiteral>(entity: Parameters<typeof repoFactory<T>>[0], { platformId, params }: DescribeInput, entityType: string): Promise<T> {
    return kit.found(repoFactory<T>(entity)().findOneBy({ id: params.id, platformId } as unknown as FindOptionsWhere<T>), entityType)
}

async function globalConnectionOf({ platformId, params, log }: DescribeInput) {
    const connection = await appConnectionService(log).getOnePublicOrThrow({ id: params.id, platformId, projectId: null })
    if (connection.scope !== AppConnectionScope.PLATFORM) {
        kit.refuse('This is not a global connection.')
    }
    return connection
}

export const securityTemplates: Record<string, AdminChangeTemplate> = {
    'POST /api/v1/global-connections/:id': async (input) => {
        const connection = await globalConnectionOf(input)
        const names = { name: connection.displayName, newName: String(input.body.displayName) }
        return summary({
            risk: 'cosmetic', page: '/platform/connections/global', verb: text(k.verbSave), changes: true,
            headline: text(k.renameConnection, names), done: text(k.renamedConnection, names),
            groups: [group(undefined, [row(text(k.groupName), value.text(connection.displayName), value.text(names.newName))])],
        })
    },
    'DELETE /api/v1/global-connections/:id': async (input) => {
        const connection = await globalConnectionOf(input)
        const names = { name: connection.displayName }
        const count = connection.flowIds?.length ?? 0
        return summary({
            risk: 'destructive', page: '/platform/connections/global', verb: text(k.verbDelete), warning: count > 0,
            headline: text(k.deleteConnection, names), done: text(k.deletedConnection, names),
            consequences: [text(k.connectionFlowsFail, { count })],
        })
    },
    'DELETE /api/v1/api-keys/:id': async (input) => {
        const key = await ownedBy<{ displayName: string, truncatedValue: string, lastUsedAt: string | null }>(ApiKeyEntity, input, 'ApiKey')
        const names = { name: key.displayName }
        return summary({
            risk: 'destructive', page: '/platform/api-keys', verb: text(k.verbRevoke),
            headline: text(k.revokeApiKey, names), done: text(k.revokedApiKey, names),
            groups: [group(undefined, [
                row(text(k.apiKey), undefined, { type: 'secret', last4: key.truncatedValue.slice(-4) }),
                row(text(k.lastUsed), undefined, { type: 'time', at: key.lastUsedAt }),
            ])],
            consequences: [text(k.apiKeyStops)],
        })
    },
    'DELETE /api/v1/signing-keys/:id': async (input) => {
        const key = await ownedBy<{ displayName: string }>(SigningKeyEntity, input, 'SigningKey')
        const names = { name: key.displayName }
        return summary({ risk: 'destructive', page: '/platform/embedding', verb: text(k.verbDelete), headline: text(k.deleteSigningKey, names), done: text(k.deletedSigningKey, names), consequences: [text(k.signingKeySignsOut)] })
    },
    'DELETE /api/v1/oauth-apps/:id': async (input) => {
        const app = await ownedBy<{ pieceName: string }>(OAuthAppEntity, input, 'OAuthApp')
        const names = { piece: (await kit.pieceNames(input))(app.pieceName) }
        return summary({ risk: 'destructive', page: '/platform/pieces', verb: text(k.verbRemove), headline: text(k.deleteOauthApp, names), done: text(k.deletedOauthApp, names), consequences: [text(k.oauthAppReconnect, names)] })
    },
    'DELETE /api/v1/event-destinations/:id': async (input) => {
        const destination = await ownedBy<{ url: string }>(EventDestinationEntity, input, 'EventDestination')
        const names = { host: URL.canParse(destination.url) ? new URL(destination.url).host : { key: k.thisDestination } }
        return summary({ risk: 'setting', page: '/platform/audit-log/streaming', verb: text(k.verbStop), headline: text(k.deleteDestination, names), done: text(k.deletedDestination, names), consequences: [text(k.destinationStops)] })
    },
    'DELETE /api/v1/secret-managers/cache': async () => {
        return summary({ risk: 'setting', page: '/platform/secret-managers', verb: text(k.verbClear), headline: text(k.clearSecrets), done: text(k.clearedSecrets), consequences: [text(k.secretsRefetch)] })
    },
}
