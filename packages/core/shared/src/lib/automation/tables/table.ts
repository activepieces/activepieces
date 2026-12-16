import { TableAutomationStatus, TableAutomationTrigger } from '@activepieces/core-piece-types'
import { BaseModelSchema, Nullable, NullableEnum } from '@activepieces/core-utils'
import { z } from 'zod'
import { Field } from './field'

export const Table = z.object({
    ...BaseModelSchema,
    name: z.string(),
    folderId: Nullable(z.string()),
    projectId: z.string(),
    externalId: z.string(),
    status: NullableEnum(TableAutomationStatus),
    trigger: NullableEnum(TableAutomationTrigger),
})

export type Table = z.infer<typeof Table>


export const PopulatedTable = Table.extend({
    fields: z.array(Field),
})

export type PopulatedTable = z.infer<typeof PopulatedTable>

export { TableAutomationStatus, TableAutomationTrigger }
