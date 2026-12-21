import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { footballFanAuth, footballFanRequest, requestId } from '../common';

export const publishPost = createAction({
  auth: footballFanAuth,
  name: 'publish_post',
  displayName: 'Publish Post',
  description: 'Publish a text, photo, video or audio post now or later.',
  props: {
    caption: Property.LongText({ displayName: 'Caption', required: false }),
    mediaUrl: Property.ShortText({
      displayName: 'Media URL',
      description: 'Public https link to a photo, video or audio file. Leave empty for a text post.',
      required: false,
    }),
    mediaKind: Property.StaticDropdown({
      displayName: 'Media Type',
      required: false,
      defaultValue: 'video',
      options: {
        options: [
          { label: 'Video', value: 'video' },
          { label: 'Photo', value: 'image' },
          { label: 'Audio', value: 'audio' },
        ],
      },
    }),
    publishAt: Property.DateTime({
      displayName: 'Publish At',
      description: 'Optional: from 5 minutes to 30 days ahead. Leave empty to publish now.',
      required: false,
    }),
    rights: Property.Checkbox({
      displayName: 'I made this or have the rights to share it',
      description: 'Needed for a photo, video or audio post.',
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const base = {
      caption: propsValue.caption ?? '',
      clientRequestId: requestId(),
      ...(propsValue.publishAt ? { publishAt: new Date(propsValue.publishAt).toISOString() } : {}),
    };
    if (!propsValue.mediaUrl) {
      return footballFanRequest(auth, HttpMethod.POST, '/v1/posts', { ...base, type: 'text', rightsDeclared: false });
    }
    if (!propsValue.rights) throw new Error('Confirm you made this or have the rights to share it.');
    const kind = propsValue.mediaKind ?? 'video';
    const upload = await footballFanRequest(auth, HttpMethod.POST, '/v1/uploads/from-url', {
      url: propsValue.mediaUrl,
      kind,
    });
    return footballFanRequest(auth, HttpMethod.POST, '/v1/posts', {
      ...base,
      type: kind === 'image' ? 'photo' : kind,
      mediaAssetIds: [upload['assetId']],
      rightsDeclared: true,
    });
  },
});
