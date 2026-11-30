import { HttpMethod } from '@activepieces/pieces-common';
import { ApFile, createAction, Property } from '@activepieces/pieces-framework';
import { xpostAuth } from '../auth';
import { xpostClient } from '../common/client';
import { xpostMedia } from '../common/media';
import { xpostProps } from '../common/props';

export const createPost = createAction({
  auth: xpostAuth,
  name: 'create_post',
  classification: 'WRITE',
  displayName: 'Create Post',
  description: 'Post now, schedule, add to your queue or save a draft — on any of your connected social accounts at once.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates one xpost post that goes out to every selected social account (X, Instagram, LinkedIn, Facebook, TikTok, YouTube, Threads, Bluesky, Pinterest). Use When to Post to publish now, at a time, in the next free queue slot, or as a draft. Each call creates a new post, so a retry publishes twice.',
    idempotent: false,
  },
  props: {
    accounts: xpostProps.accounts({ required: true }),
    caption: Property.LongText({
      displayName: 'Caption',
      description: 'The text of the post, sent to every account you picked. Only an Instagram or Facebook story can go without one.',
      placeholder: 'Our spring collection is live!',
      required: false,
    }),
    when: Property.StaticDropdown({
      displayName: 'When to Post',
      required: true,
      defaultValue: 'now',
      options: {
        disabled: false,
        options: [
          { label: 'Now', value: 'now', description: 'Right away', icon: 'send' },
          { label: 'Schedule', value: 'at_time', description: 'At a set time', icon: 'calendar' },
          { label: 'Add to Queue', value: 'next_slot', description: 'Next free slot', icon: 'inbox' },
          { label: 'Save as Draft', value: 'draft', description: 'Finish it in xpost', icon: 'text' },
        ],
      },
      display: 'cards',
    }),
    scheduledAt: Property.DateTime({
      displayName: 'Scheduled Time',
      description: 'Used only with Schedule. Include a time zone offset, e.g. 2026-12-01T09:00:00+01:00; a time ending in Z is UTC.',
      required: false,
    }),
    mediaFiles: Property.Array({
      displayName: 'Media Files',
      description: 'Pictures, videos or a PDF to attach, in the order they should appear. Usually a file from an earlier step.',
      required: false,
      properties: {
        file: Property.File({ displayName: 'File', required: true }),
        altText: Property.ShortText({
          displayName: 'Alt Text',
          description: 'Describes the picture for people using screen readers. Used on X and Bluesky.',
          required: false,
        }),
      },
    }),
    mediaUrls: Property.Array({
      displayName: 'Media URLs',
      description: 'Public https links to pictures or videos, attached after any files above. xpost downloads each one.',
      required: false,
    }),
    platformConfigurations: Property.Json({
      displayName: 'Per-Network Options',
      description:
        'Optional settings per network, keyed by network name. For example {"instagram": {"placement": "stories"}, "x": {"first_comment": "Link below"}, "pinterest": {"title": "Spring"}}. The full list for each account is at https://xpost.to/api/v1/openapi.json (GET /posting-rules).',
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'destination', display: 'section', label: 'Post to', icon: 'users', props: ['accounts'] },
    { key: 'content', display: 'section', label: 'Content', icon: 'text', props: ['caption', 'mediaFiles', 'mediaUrls'] },
    { key: 'publishing', display: 'section', label: 'Publishing', icon: 'calendar', props: ['when', 'scheduledAt'] },
    { key: 'advanced', display: 'section', label: 'Advanced', icon: 'sliders', props: ['platformConfigurations'] },
  ],
  async run({ auth, propsValue }) {
    const token = auth.secret_text;
    const when = propsValue.when;
    if (when === 'at_time' && !propsValue.scheduledAt) {
      throw new Error('Pick a Scheduled Time, or choose another option under When to Post.');
    }
    const files = (propsValue.mediaFiles ?? []).filter(isFileEntry);
    const urls = (propsValue.mediaUrls ?? []).filter(
      (url): url is string => typeof url === 'string' && url.trim().length > 0,
    );
    const fromFiles = await uploadInOrder({
      items: files,
      upload: (entry) => xpostMedia.uploadFile({ token, file: entry.file, altText: entry.altText }),
    });
    const fromUrls = await uploadInOrder({
      items: urls,
      upload: (url) => xpostMedia.uploadUrl({ token, url: url.trim() }),
    });
    const mediaIds = [...fromFiles, ...fromUrls].map((media) => media.id);
    const body = {
      social_accounts: propsValue.accounts,
      ...(propsValue.caption ? { caption: propsValue.caption } : {}),
      ...(mediaIds.length > 0 ? { media_ids: mediaIds } : {}),
      ...(when === 'at_time' ? { scheduled_at: propsValue.scheduledAt } : {}),
      ...(when === 'next_slot' ? { scheduled_at: 'next_slot' } : {}),
      ...(when === 'draft' ? { is_draft: true } : {}),
      ...(propsValue.platformConfigurations ? { platform_configurations: propsValue.platformConfigurations } : {}),
    };
    const created = await xpostClient.request<CreatedPost>({ token, method: HttpMethod.POST, path: '/posts', body });
    return {
      id: created.id,
      status: created.status,
      scheduled_at: created.scheduled_at ?? null,
      publishes: created.publishes ?? null,
      timezone: created.timezone ?? null,
      message: created.message ?? null,
      preview_url: created.preview_url ?? created.approval_url ?? null,
      needs_approval: created.status === 'pending_approval',
      media_ids: mediaIds,
    };
  },
});

async function uploadInOrder<T>({
  items,
  upload,
}: {
  items: T[];
  upload: (item: T) => Promise<{ id: string; kind: string }>;
}): Promise<{ id: string; kind: string }[]> {
  return items.reduce<Promise<{ id: string; kind: string }[]>>(
    async (done, item) => [...(await done), await upload(item)],
    Promise.resolve([]),
  );
}

function isFileEntry(entry: unknown): entry is { file: ApFile; altText?: string } {
  return typeof entry === 'object' && entry !== null && 'file' in entry && entry.file instanceof ApFile;
}

type CreatedPost = {
  id: string;
  status: string;
  scheduled_at?: string | null;
  publishes?: string | null;
  timezone?: string;
  message?: string;
  preview_url?: string;
  approval_url?: string;
};
