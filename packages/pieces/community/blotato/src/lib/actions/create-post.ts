import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall, normalizeTimestamp } from '../common/client';
import {
  PLATFORMS_REQUIRING_MEDIA,
  buildPlatformTarget,
} from '../common/platforms';
import {
  accountDropdown,
  fetchConnectedAccounts,
  platformTargetProperties,
} from '../common/props';

export const createPost = createAction({
  auth: blotatoAuth,
  name: 'create_post',
  classification: 'WRITE',
  displayName: 'Create Post',
  description:
    'Publish or schedule a social media post through a connected Blotato account.',
  audience: 'both',
  aiMetadata: {
    description:
      'Submits a social post to Blotato for immediate publishing or future scheduling. Publishing runs asynchronously — use Get Post Status with the returned postSubmissionId to verify completion. Attach media URLs returned by Upload Media or Upload File. Not idempotent.',
    idempotent: false,
  },
  props: {
    accountId: accountDropdown({
      displayName: 'Social Account',
      description: 'Select the connected Blotato social account to publish to.',
    }),
    text: Property.LongText({
      displayName: 'Post Text',
      description:
        'Caption or message text. May be empty for media-only posts on platforms that allow it.',
      required: false,
    }),
    mediaUrls: Property.Array({
      displayName: 'Media URLs',
      description:
        'One URL per item. Use URLs returned by Blotato Upload Media or Upload File.',
      required: false,
    }),
    scheduledTime: Property.DateTime({
      displayName: 'Scheduled Time',
      description:
        'Future ISO 8601 date and time to schedule the post. Leave empty to publish immediately.',
      required: false,
    }),
    platformSettings: platformTargetProperties,
  },
  async run(context) {
    const { accountId, text, mediaUrls, scheduledTime, platformSettings } =
      context.propsValue;
    const accounts = await fetchConnectedAccounts(context.auth);
    const account = accounts.find((a) => String(a.id) === String(accountId));
    if (!account) {
      throw new Error('Select a valid connected Blotato account.');
    }

    const platform = account.platform;
    const normalizedText = typeof text === 'string' ? text : '';
    const normalizedMedia = Array.isArray(mediaUrls)
      ? mediaUrls
          .map((item) => String(item ?? '').trim())
          .filter(Boolean)
      : [];

    if (
      !normalizedText.trim() &&
      (normalizedMedia.length === 0 || platform === 'googlebusiness')
    ) {
      throw new Error(
        'Add post text or supported media for the selected destination.',
      );
    }
    if (
      PLATFORMS_REQUIRING_MEDIA.has(platform) &&
      normalizedMedia.length === 0
    ) {
      throw new Error(`Add at least one media URL for ${platform}.`);
    }

    const target = buildPlatformTarget(
      platform,
      (platformSettings as Record<string, unknown> | undefined) ?? {},
    );

    const payload: Record<string, unknown> = {
      post: {
        accountId: String(account.id),
        content: {
          platform,
          text: normalizedText,
          mediaUrls: normalizedMedia,
        },
        target,
      },
    };

    if (scheduledTime) {
      const iso = normalizeTimestamp(scheduledTime, 'Scheduled Time');
      if (new Date(iso).getTime() <= Date.now()) {
        throw new Error('Choose a scheduled time in the future.');
      }
      payload['scheduledTime'] = iso;
    }

    const response = await blotatoApiCall<{ postSubmissionId?: string }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/posts',
      body: payload,
    });

    const postSubmissionId = response.body?.postSubmissionId;
    if (!postSubmissionId) {
      throw new Error(
        'Blotato returned no postSubmissionId. Check your Blotato posts before retrying.',
      );
    }

    return {
      id: postSubmissionId,
      postSubmissionId,
    };
  },
});
