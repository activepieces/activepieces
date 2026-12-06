import { ApplicationEventName, UpgradeNoteStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { applicationEvents } from '../../helper/application-events'

export const upgradeNoteStatusSideEffects = (log: FastifyBaseLogger) => ({
    onUpdated({ platformId, userId, ip, noteId, previousStatus, status, note }: OnUpdatedParams): void {
        applicationEvents(log).sendUserEvent({ platformId, userId, ip }, {
            action: ApplicationEventName.UPGRADE_NOTE_STATUS_UPDATED,
            data: { noteId, previousStatus, status, note },
        })
    },
})

type OnUpdatedParams = {
    platformId: string
    userId: string
    ip?: string
    noteId: string
    previousStatus: UpgradeNoteStatus | null
    status: UpgradeNoteStatus | null
    note: string | null
}
