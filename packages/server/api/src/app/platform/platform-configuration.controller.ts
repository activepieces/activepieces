import { isNil, tryCatchSync } from '@activepieces/core-utils'
import { ListPlatformSettingsResponse, PlatformConfiguration, PrincipalType, SERVICE_KEY_SECURITY_OPENAPI, UpdatePlatformConfigurationRequestBody } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { StatusCodes } from 'http-status-codes'
import { securityAccess } from '../core/security/authorization/fastify-security'
import { websocketService } from '../core/websockets.service'
import { platformAdminApi } from '../mcp/platform-admin/platform-admin-api'
import { platformConfigurationService } from './platform-configuration.service'
import { platformSettings } from './platform-settings'
import { platformSettingsStore } from './platform-settings-store'

export const platformConfigurationController: FastifyPluginAsyncZod = async (app) => {
    app.addHook('onRoute', platformAdminApi.page('admin-guide/guides/configurations'))
    app.get('/', GetPlatformConfigurationEndpoint, async (request) => {
        return platformConfigurationService(request.log).getOrCreateForPlatform({
            platformId: request.principal.platform.id,
        })
    })

    app.get('/settings', ListPlatformSettingsEndpoint, async (request) => {
        await platformSettingsStore.refresh({ log: request.log })
        return { settings: platformSettings.list() }
    })

    app.post('/', UpdatePlatformConfigurationEndpoint, async (request) => {
        const configuration = await platformConfigurationService(request.log).update({
            platformId: request.principal.platform.id,
            isProductTelemetryEnabled: request.body.isProductTelemetryEnabled,
            isInfraSetupTelemetryEnabled: request.body.isInfraSetupTelemetryEnabled,
            maxBarrierSignals: request.body.maxBarrierSignals,
            aiSpecificModelsVisible: request.body.aiSpecificModelsVisible,
            defaultChatModel: request.body.defaultChatModel,
            settings: request.body.settings,
        })
        if (!isNil(request.body.settings)) {
            tryCatchSync(() => websocketService.notifyWorkers().settingsChanged())
        }
        return configuration
    })
}

const GetPlatformConfigurationEndpoint = {
    config: {
        security: securityAccess.publicPlatform([PrincipalType.USER]),
    },
    schema: {
        response: {
            [StatusCodes.OK]: PlatformConfiguration,
        },
    },
}

const ListPlatformSettingsEndpoint = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['platform-configuration'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'List the platform settings that can be saved in Platform Admin, with the value in effect and whether it comes from a saved value, an environment variable or the default.',
        response: {
            [StatusCodes.OK]: ListPlatformSettingsResponse,
        },
    },
}

const UpdatePlatformConfigurationEndpoint = {
    config: {
        mcp: { writableFields: ['isProductTelemetryEnabled', 'isInfraSetupTelemetryEnabled', 'maxBarrierSignals', 'aiSpecificModelsVisible', 'defaultChatModel'] },
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
    },
    schema: {
        tags: ['platform-configuration'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Update platform settings, including the default chat model and whether specific AI models are visible to builders.',
        body: UpdatePlatformConfigurationRequestBody,
        response: {
            [StatusCodes.OK]: PlatformConfiguration,
        },
    },
}
