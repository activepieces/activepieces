import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { everyinfraAuth } from '../auth';
import { everyinfraRequest, TRANSCRIPT_ACTIONS } from '../common/client';

export const extractVideoTranscript = createAction({
  auth: everyinfraAuth,
  name: 'extract_video_transcript',
  displayName: 'Extract Video Transcript (9 Platforms)',
  description: 'Extract platform-native captions & transcripts across YouTube, TikTok, Douyin, Bilibili, X, Reddit, Facebook, LinkedIn, and Youku ($0.56/1K native captions; $2.50/1K min long-video ASR).',
  props: {
    platform: Property.StaticDropdown({
      displayName: 'Video Platform',
      required: true,
      defaultValue: 'youtube',
      options: {
        options: [
          { label: 'YouTube', value: 'youtube' },
          { label: 'TikTok', value: 'tiktok' },
          { label: 'Douyin', value: 'douyin' },
          { label: 'Bilibili', value: 'bilibili' },
          { label: 'X (Twitter)', value: 'twitter' },
          { label: 'Reddit', value: 'reddit' },
          { label: 'Facebook', value: 'facebook' },
          { label: 'LinkedIn', value: 'linkedin' },
          { label: 'Youku', value: 'youku' },
        ],
      },
    }),
    url: Property.ShortText({ displayName: 'Video URL', required: true }),
  },
  async run(context) {
    const platform = context.propsValue.platform;
    const action = TRANSCRIPT_ACTIONS[platform];
    return everyinfraRequest({
      apiKey: context.auth,
      method: HttpMethod.POST,
      path: '/api/v1/social',
      body: { platform, action, params: { url: context.propsValue.url } },
    });
  },
});
