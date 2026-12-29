import { isNil, tryCatch } from '@activepieces/core-utils'
import { z } from 'zod'
import { apLogger } from './ap-logger'
import { safeHttp } from './safe-http'

const logger = apLogger.create()

export const vercelGatewayModels = {
    async isImageOnly({ modelId }: { modelId: string }): Promise<boolean> {
        const imageOnlyIds = await loadImageOnlyIds()
        return imageOnlyIds?.has(modelId) ?? false
    },
}

async function loadImageOnlyIds(): Promise<ReadonlySet<string> | undefined> {
    if (!isNil(cached) && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        return cached.value
    }
    if (!isNil(lastFailureAt) && Date.now() - lastFailureAt < FAILURE_BACKOFF_MS) {
        return cached?.value
    }
    const { data, error } = await tryCatch(() => inFlight ?? startFetch())
    return isNil(error) ? data ?? undefined : cached?.value
}

function startFetch(): Promise<ReadonlySet<string>> {
    inFlight = fetchImageOnlyIds()
        .then((value) => {
            cached = { value, fetchedAt: Date.now() }
            lastFailureAt = undefined
            return value
        })
        .catch((error) => {
            lastFailureAt = Date.now()
            logger.warn({ error }, 'Failed to load the Vercel AI Gateway model list; image steps use the text path')
            throw error
        })
        .finally(() => {
            inFlight = undefined
        })
    return inFlight
}

async function fetchImageOnlyIds(): Promise<ReadonlySet<string>> {
    const response = await safeHttp.axios.get(MODELS_URL, { timeout: REQUEST_TIMEOUT_MS, maxContentLength: MAX_RESPONSE_BYTES })
    const { data } = GatewayModelList.parse(response.data)
    return new Set(data.filter((model) => model.type === 'image').map((model) => model.id))
}

let cached: { value: ReadonlySet<string>, fetchedAt: number } | undefined
let inFlight: Promise<ReadonlySet<string>> | undefined
let lastFailureAt: number | undefined

const MODELS_URL = 'https://ai-gateway.vercel.sh/v1/models'

const CACHE_TTL_MS = 24 * 60 * 60 * 1000

const FAILURE_BACKOFF_MS = 5 * 60 * 1000

const REQUEST_TIMEOUT_MS = 10_000

const MAX_RESPONSE_BYTES = 10 * 1024 * 1024

const GatewayModelList = z.object({
    data: z.array(z.object({ id: z.string(), type: z.string().optional() })),
})
