import { Runtime } from '@activepieces/sandbox'
import { ApLogger } from '@activepieces/server-utils'
import { ApiToWorkerContract, WorkerToApiContract } from '@activepieces/shared'

export function createApiToWorkerHandlers({ getRuntime, apiClient, getInternalApiUrl, refreshSettings, log }: CreateApiToWorkerHandlersParams): ApiToWorkerContract {
    return {
        flowPublished({ flowId, flowVersionId, projectId }) {
            log.info({ flowId, flowVersionId, projectId, message: 'Flow published, prewarming flow cache' })
            void getRuntime()?.prewarm({
                log,
                apiClient,
                internalApiUrl: getInternalApiUrl(),
                flow: { id: flowId, versionId: flowVersionId, projectId },
            })
        },
        settingsChanged() {
            log.info({ message: 'Settings changed on the app, fetching them again' })
            refreshSettings().catch((error: unknown) => {
                log.error({ error, message: 'Failed to fetch settings after a change' })
            })
        },
    }
}

type CreateApiToWorkerHandlersParams = {
    getRuntime: () => Runtime | null
    apiClient: WorkerToApiContract
    getInternalApiUrl: () => string
    refreshSettings: () => Promise<void>
    log: ApLogger
}
