export interface BlotatoAccount {
  id: string;
  platform: string;
  username?: string;
  fullname?: string;
}

export interface BlotatoSubaccount {
  id: string;
  name?: string;
  accountId?: string;
}

export interface PlatformFieldSpec {
  key: string;
  label: string;
  type: 'string' | 'boolean' | 'dropdown' | 'destination';
  required?: boolean;
  description?: string;
  choices?: Array<{ label: string; value: string }>;
}

export const PLATFORM_LABELS: Record<string, string> = {
  twitter: 'X (Twitter)',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  pinterest: 'Pinterest',
  threads: 'Threads',
  bluesky: 'Bluesky',
  youtube: 'YouTube',
  slack: 'Slack',
  discord: 'Discord',
  googlebusiness: 'Google Business Profile',
};

export const PLATFORMS_REQUIRING_MEDIA = new Set([
  'instagram',
  'youtube',
  'pinterest',
  'tiktok',
]);

export const DESTINATION_PLATFORMS = new Set([
  'facebook',
  'linkedin',
  'slack',
  'discord',
  'googlebusiness',
  'pinterest',
]);

export const PLATFORM_TARGET_FIELDS: Record<string, PlatformFieldSpec[]> = {
  facebook: [
    { key: 'pageId', label: 'Facebook Page', type: 'destination', required: true },
    {
      key: 'mediaType',
      label: 'Media Type',
      type: 'dropdown',
      choices: [
        { label: 'Reel', value: 'reel' },
        { label: 'Story', value: 'story' },
      ],
    },
    { key: 'link', label: 'Link Preview URL', type: 'string' },
    { key: 'isAiGenerated', label: 'AI-Generated Media', type: 'boolean' },
  ],
  linkedin: [
    {
      key: 'pageId',
      label: 'LinkedIn Company Page',
      type: 'destination',
      description: 'Leave empty to publish to your personal profile.',
    },
  ],
  instagram: [
    {
      key: 'mediaType',
      label: 'Media Type',
      type: 'dropdown',
      choices: [
        { label: 'Reel', value: 'reel' },
        { label: 'Story', value: 'story' },
      ],
    },
    { key: 'altText', label: 'Image Alt Text', type: 'string' },
    { key: 'isAiGenerated', label: 'AI-Generated Media', type: 'boolean' },
  ],
  pinterest: [
    { key: 'boardId', label: 'Pinterest Board', type: 'destination', required: true },
    { key: 'title', label: 'Pin Title', type: 'string' },
    { key: 'link', label: 'Destination Link', type: 'string' },
    { key: 'altText', label: 'Image Alt Text', type: 'string' },
  ],
  youtube: [
    { key: 'title', label: 'Video Title', type: 'string', required: true },
    {
      key: 'privacyStatus',
      label: 'Video Privacy',
      type: 'dropdown',
      required: true,
      choices: [
        { label: 'Private', value: 'private' },
        { label: 'Unlisted', value: 'unlisted' },
        { label: 'Public', value: 'public' },
      ],
    },
    {
      key: 'shouldNotifySubscribers',
      label: 'Notify Subscribers',
      type: 'boolean',
      required: true,
    },
    { key: 'isMadeForKids', label: 'Made for Kids', type: 'boolean' },
    { key: 'containsSyntheticMedia', label: 'Contains Synthetic Media', type: 'boolean' },
  ],
  slack: [{ key: 'channelId', label: 'Slack Channel', type: 'destination', required: true }],
  discord: [
    { key: 'channelId', label: 'Discord Channel', type: 'destination', required: true },
    {
      key: 'title',
      label: 'Forum Post or Thread Title',
      type: 'string',
      description: 'Required when posting to a forum channel.',
    },
  ],
  googlebusiness: [
    { key: 'locationId', label: 'Business Location', type: 'destination', required: true },
  ],
  tiktok: [
    {
      key: 'privacyLevel',
      label: 'Post Privacy',
      type: 'dropdown',
      required: true,
      choices: [
        { label: 'Only Me (SELF_ONLY)', value: 'SELF_ONLY' },
        { label: 'Public (PUBLIC_TO_EVERYONE)', value: 'PUBLIC_TO_EVERYONE' },
        { label: 'Friends (MUTUAL_FOLLOW_FRIENDS)', value: 'MUTUAL_FOLLOW_FRIENDS' },
        { label: 'Followers (FOLLOWER_OF_CREATOR)', value: 'FOLLOWER_OF_CREATOR' },
      ],
    },
    { key: 'disabledComments', label: 'Disable Comments', type: 'boolean', required: true },
    { key: 'disabledDuet', label: 'Disable Duet', type: 'boolean', required: true },
    { key: 'disabledStitch', label: 'Disable Stitch', type: 'boolean', required: true },
    {
      key: 'isBrandedContent',
      label: 'Paid Third-Party Partnership',
      type: 'boolean',
      required: true,
    },
    {
      key: 'isYourBrand',
      label: 'Promotes Your Own Brand',
      type: 'boolean',
      required: true,
    },
    { key: 'isAiGenerated', label: 'AI-Generated Content', type: 'boolean', required: true },
  ],
  threads: [
    {
      key: 'replyControl',
      label: 'Who Can Reply',
      type: 'dropdown',
      choices: [
        { label: 'Everyone', value: 'everyone' },
        { label: 'Accounts You Follow', value: 'accounts_you_follow' },
        { label: 'Mentioned Only', value: 'mentioned_only' },
      ],
    },
  ],
  bluesky: [],
  twitter: [],
};

export function buildPlatformTarget(
  platform: string,
  targetValues: Record<string, unknown>,
): Record<string, unknown> {
  const fields = PLATFORM_TARGET_FIELDS[platform];
  if (!fields) {
    throw new Error(`Platform "${platform}" is not supported for publishing.`);
  }
  const target: Record<string, unknown> = { targetType: platform };
  for (const field of fields) {
    const raw = targetValues[field.key];
    if (raw === undefined || raw === null || raw === '') {
      if (field.required) {
        throw new Error(`Set ${field.key} (${field.label}) for ${platform}.`);
      }
      continue;
    }
    if (field.type === 'boolean') {
      if (raw !== true && raw !== false && raw !== 'true' && raw !== 'false') {
        throw new Error(`Choose true or false for ${field.key}.`);
      }
      target[field.key] = raw === true || raw === 'true';
    } else {
      target[field.key] = String(raw);
    }
  }
  return target;
}
