import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const scheduleClipAction = createAction({
  auth: reapAuth,
  name: 'schedule_clip',
  displayName: 'Schedule Clip',
  description: 'Post a finished clip to your social accounts at a later time',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Schedules one completed Reap clip to be posted publicly to one or more connected social accounts at a time at least 50 minutes from now. Use Publish Clip to post at once instead. Each call creates a new scheduled post, so a retry schedules the clip twice.',
    idempotent: false,
  },
  props: {
    projectId: reapProps.project({ description: 'The project the clip belongs to.' }),
    clipId: reapProps.clip({ description: 'The clip to post. Its status must be completed.' }),
    integrations: reapProps.integrations(),
    scheduleDate: Property.DateTime({
      displayName: 'Post At',
      description: 'When the clip goes out. Reap needs a time at least 50 minutes from now.',
      required: true,
    }),
    ...reapProps.postText(),
  },
  async run({ auth, propsValue }) {
    const integrations = reapApi.strings(propsValue.integrations);
    if (integrations.length === 0) {
      throw new Error('Choose at least one social account to post to.');
    }
    const time = Date.parse(propsValue.scheduleDate);
    if (Number.isNaN(time)) {
      throw new Error(`Post At is not a date Reap can read: "${propsValue.scheduleDate}". Use a date like 2026-01-31T09:00:00Z.`);
    }
    const { platformSettings, ...text } = reapApi.postText(propsValue);
    const scheduled = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/schedule-clips',
      body: {
        clips: [{ projectId: reapApi.text(propsValue.projectId), clipId: reapApi.text(propsValue.clipId), ...text }],
        integrations,
        scheduleDate: Math.floor(time / 1000),
        platformSettings,
      },
    });
    const [post] = reapApi.records(scheduled['posts']);
    if (post === undefined) {
      const [failure] = reapApi.records(scheduled['failed']);
      const availableAt = reapApi.text(failure?.['availableAt']);
      throw new Error(
        [
          'Reap did not schedule the clip.',
          reapApi.text(failure?.['error']),
          availableAt === undefined ? undefined : `Its accounts can post it from ${availableAt}.`,
        ]
          .filter((part) => part !== undefined)
          .join(' ')
      );
    }
    return reapApi.post(post);
  },
});
