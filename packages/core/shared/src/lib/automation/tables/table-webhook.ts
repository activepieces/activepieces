import { TableWebhookEventType } from '@activepieces/core-piece-types'
import { BaseModelSchema } from '@activepieces/core-utils'
import { z } from 'zod'

export const TableWebhook = z.object({
    ...BaseModelSchema,
    projectId: z.string(),
    tableId: z.string(),
    events: z.array(z.nativeEnum(TableWebhookEventType)),
    flowId: z.string(),
})

export type TableWebhook = z.infer<typeof TableWebhook>

export { TableWebhookEventType }
