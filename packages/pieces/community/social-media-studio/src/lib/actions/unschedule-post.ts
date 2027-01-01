import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const unschedulePost = createAction({
  auth: socialMediaStudioAuth,
  name: 'unschedule_post',
  classification: 'WRITE',
  displayName: 'Unschedule Post',
  description: 'Removes a post from the publishing queue.',
  audience: 'both',
  aiMetadata: {
    description:
      'Take a scheduled post off the schedule: cancels its queued publication, clears the scheduled time and sets the status back to pending (shown as "Unscheduled" in the app). The post stays in the workspace and can be scheduled again with "Schedule Post". Only a SCHEDULED post can be unscheduled: a published, failed, publishing or pending-approval post is refused, and one already off the schedule is returned unchanged.',
    idempotent: true,
  },
  props: {
    id: Property.ShortText({
      displayName: 'ID',
      required: true,
      description: 'Post UUID',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'unschedule_post',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
