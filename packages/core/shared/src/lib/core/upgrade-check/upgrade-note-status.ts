import { z } from 'zod'

export enum UpgradeNoteStatus {
    DONE = 'done',
    NOT_APPLICABLE = 'not-applicable',
}

export const UpgradeNoteStatusRecord = z.object({
    noteId: z.string(),
    status: z.enum(UpgradeNoteStatus),
    note: z.string().nullable(),
    matchCountAtChange: z.number().int().min(0),
    statusChangedBy: z.string().nullable(),
    statusChangedAt: z.string(),
})

export const SetUpgradeNoteStatusParams = z.object({
    noteId: z.string().min(1).max(255),
})

export const SetUpgradeNoteStatusRequest = z.object({
    status: z.enum(UpgradeNoteStatus).nullable(),
    note: z.string().max(2000).optional(),
})

export type UpgradeNoteStatusRecord = z.infer<typeof UpgradeNoteStatusRecord>
export type SetUpgradeNoteStatusParams = z.infer<typeof SetUpgradeNoteStatusParams>
export type SetUpgradeNoteStatusRequest = z.infer<typeof SetUpgradeNoteStatusRequest>
