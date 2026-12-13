import { UpgradeFindingSubject } from '@activepieces/shared'

export type UpgradeCheckMatch = {
    subject: UpgradeFindingSubject
    detail: string
    unsupported?: boolean
}
