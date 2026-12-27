import { BrowserProvider, BrowserProviderInfo } from '@activepieces/shared'
import { anchorAdapter } from './anchor-adapter'
import { BrowserProviderAdapter } from './browser-provider'
import { kernelAdapter } from './kernel-adapter'

export const browserProviders = {
    get(provider: BrowserProvider): BrowserProviderAdapter {
        return ADAPTERS[provider]
    },
    info(): BrowserProviderInfo[] {
        return Object.values(ADAPTERS).map((adapter) => ({
            provider: adapter.provider,
            readOnlyPreview: adapter.capabilities.readOnlyPreview,
            revocablePreview: adapter.capabilities.revocablePreview,
            stealth: adapter.capabilities.stealth,
            dashboardNotes: [...adapter.capabilities.dashboardNotes],
        }))
    },
}

const ADAPTERS: Record<BrowserProvider, BrowserProviderAdapter> = {
    [BrowserProvider.ANCHOR]: anchorAdapter,
    [BrowserProvider.KERNEL]: kernelAdapter,
}
