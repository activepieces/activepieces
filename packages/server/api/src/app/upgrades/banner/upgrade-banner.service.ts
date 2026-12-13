import { isNil } from '@activepieces/core-utils'
import { apVersionUtil } from '@activepieces/server-utils'
import { GetReleaseFeedResponse, ReleaseFeedStatus, releaseVersion, UpgradeBannerState } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { releaseFeedService } from '../../release-feed/release-feed.service'
import { userRepo } from '../../user/user-service'
import { feedFreshness } from '../feed-freshness'

export const upgradeBannerService = (log: FastifyBaseLogger) => ({
    async get({ userId, platformId }: UserParams): Promise<UpgradeBannerState> {
        return stateFor({ log, userId, platformId })
    },
    async dismiss({ userId, platformId, tag }: UserParams & { tag: string }): Promise<UpgradeBannerState> {
        await userRepo().update({ id: userId, platformId }, { releaseBannerDismissedFor: tag })
        return stateFor({ log, userId, platformId })
    },
})

export const upgradeBannerState = {
    of({ feed, runningTag, dismissedTag, now }: { feed: GetReleaseFeedResponse, runningTag: string, dismissedTag: string | null, now: number }): UpgradeBannerState {
        const latestTag = apVersionUtil.getLatestRelease({ entries: feed.entries })
        const feedUsable = feed.status === ReleaseFeedStatus.OK && !feedFreshness.of({ fetchedAt: feed.fetchedAt, now }).stale
        const dot = feedUsable && !isNil(latestTag) && releaseVersion.compare({ a: latestTag, b: runningTag }) > 0
        return {
            runningTag,
            latestTag,
            dismissedTag,
            show: dot && dismissedTag !== latestTag,
            dot,
        }
    },
}

async function stateFor({ log, userId, platformId }: UserParams & { log: FastifyBaseLogger }): Promise<UpgradeBannerState> {
    const feed = await releaseFeedService(log).get()
    const user = await userRepo().findOneBy({ id: userId, platformId })
    return upgradeBannerState.of({
        feed,
        runningTag: apVersionUtil.getRunningTag(),
        dismissedTag: user?.releaseBannerDismissedFor ?? null,
        now: Date.now(),
    })
}

type UserParams = {
    userId: string
    platformId: string
}
