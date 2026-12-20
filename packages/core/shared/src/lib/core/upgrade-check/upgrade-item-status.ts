import { z } from 'zod'

export enum UpgradeItemStatus {
    DONE = 'done',
    NOT_APPLICABLE = 'not-applicable',
}

export const UpgradeItemStatusRecord = z.object({
    itemId: z.string(),
    status: z.enum(UpgradeItemStatus),
    note: z.string().nullable(),
    matchCountAtChange: z.number().int().min(0),
    statusChangedBy: z.string().nullable(),
    statusChangedAt: z.string(),
})

export const SetUpgradeItemStatusParams = z.object({
    itemId: z.string().min(1).max(255),
})

export const SetUpgradeItemStatusRequest = z.object({
    status: z.enum(UpgradeItemStatus).nullable(),
    note: z.string().max(2000).optional(),
})

export type UpgradeItemStatusRecord = z.infer<typeof UpgradeItemStatusRecord>
export type SetUpgradeItemStatusParams = z.infer<typeof SetUpgradeItemStatusParams>
export type SetUpgradeItemStatusRequest = z.infer<typeof SetUpgradeItemStatusRequest>
