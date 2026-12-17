import { isNil } from '@activepieces/core-utils'
import { UpgradeFeedFreshness } from '@activepieces/shared'

export const feedFreshness = {
    of({ fetchedAt, now }: { fetchedAt: string | null, now: number }): UpgradeFeedFreshness {
        if (isNil(fetchedAt)) {
            return { fetchedAt: null, ageSeconds: null, stale: true }
        }
        const ageSeconds = Math.max(0, Math.floor((now - Date.parse(fetchedAt)) / 1000))
        return { fetchedAt, ageSeconds, stale: ageSeconds > FEED_STALE_AFTER_SECONDS }
    },
}

const FEED_STALE_AFTER_SECONDS = 24 * 60 * 60
