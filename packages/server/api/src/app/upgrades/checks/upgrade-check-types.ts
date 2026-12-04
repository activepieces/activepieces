import { UpgradeFindingSubject } from '@activepieces/shared'

export class UnsupportedCheckError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'UnsupportedCheckError'
    }
}

export type UpgradeCheckMatch = {
    subject: UpgradeFindingSubject
    detail: string
    unsupported?: boolean
}
