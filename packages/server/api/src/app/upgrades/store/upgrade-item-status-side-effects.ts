import { ApplicationEventName, UpgradeItemStatus } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { applicationEvents } from '../../helper/application-events'

export const upgradeItemStatusSideEffects = (log: FastifyBaseLogger) => ({
    onUpdated({ platformId, userId, ip, itemId, previousStatus, status, note }: OnUpdatedParams): void {
        applicationEvents(log).sendUserEvent({ platformId, userId, ip }, {
            action: ApplicationEventName.UPGRADE_ITEM_STATUS_UPDATED,
            data: { itemId, previousStatus, status, note },
        })
    },
})

type OnUpdatedParams = {
    platformId: string
    userId: string
    ip?: string
    itemId: string
    previousStatus: UpgradeItemStatus | null
    status: UpgradeItemStatus | null
    note: string | null
}
