import { z } from 'zod'
import { ReleaseTag } from '../release-feed'

export const UpgradeBannerState = z.object({
    runningTag: z.string(),
    latestTag: z.string().nullable(),
    dismissedTag: z.string().nullable(),
    show: z.boolean(),
    dot: z.boolean(),
})

export const DismissUpgradeBannerRequest = z.object({
    tag: ReleaseTag,
})

export type UpgradeBannerState = z.infer<typeof UpgradeBannerState>
export type DismissUpgradeBannerRequest = z.infer<typeof DismissUpgradeBannerRequest>
