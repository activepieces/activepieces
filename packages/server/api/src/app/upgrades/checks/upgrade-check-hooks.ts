import { hooksFactory } from '../../helper/hooks-factory'

export const upgradeCheckHooks = hooksFactory.create<UpgradeCheckHooks>(() => ({
    listOAuthApps: async () => [],
}))

type UpgradeCheckHooks = {
    listOAuthApps(params: { platformId: string, pieceName: string }): Promise<UpgradeCheckOAuthApp[]>
}

type UpgradeCheckOAuthApp = {
    id: string
    pieceName: string
}
