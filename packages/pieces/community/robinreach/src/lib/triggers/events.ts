import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';
import { robinreachWebhooks } from '../common/webhooks';

export const robinreachTriggers = events().map(eventTrigger);

function eventTrigger({ name, displayName, event, when, note, data }: RobinreachEvent) {
  return createTrigger({
    auth: robinreachAuth,
    name,
    classification: 'READ',
    displayName,
    description: `Triggers when ${when}`,
    aiMetadata: {
      description: `Fires once, within seconds, when ${when}.${note === undefined ? '' : ` ${note}`} RobinReach sends it as a signed webhook; each enabled trigger uses one of the 10 webhooks a brand may have.`,
    },
    type: TriggerStrategy.WEBHOOK,
    props: {
      brandId: robinreachProps.brand({ description: 'Leave empty for every brand the API key can reach.' }),
    },
    sampleData: robinreachWebhooks.flatEvent({
      id: 'evt_1c626cf6bcb54613a8053e24d5361527',
      type: event,
      created_at: '2026-11-02T19:44:29Z',
      data: { brand: { id: 'eb6679ea1fa18d71', name: 'Acme Inc' }, ...data },
    }),
    async onEnable(context) {
      await robinreachWebhooks.enable({
        apiKey: context.auth.secret_text,
        brandId: robinreachApi.text(context.propsValue.brandId),
        store: context.store,
        webhookUrl: context.webhookUrl,
        event,
        description: `Activepieces: ${displayName}`,
      });
    },
    async onDisable(context) {
      await robinreachWebhooks.disable({ apiKey: context.auth.secret_text, store: context.store });
    },
    async run(context) {
      const received = await robinreachWebhooks.receive({ store: context.store, payload: context.payload, event });
      return received === null ? [] : [received];
    },
  });
}

function events(): RobinreachEvent[] {
  const profile = { id: 37, name: 'Acme Facebook', platform: 'facebook' };
  const author = { name: 'Jane Doe', avatar_url: 'https://example.com/jane.jpg' };
  const post = {
    id: 1458,
    status: 'published',
    content: 'New product launch next week!',
    publish_time: '2026-11-02T19:44:00Z',
    timezone: 'America/New_York',
    labels: ['Launch'],
    creation_source: 'api',
    platform_options: {},
    attachments: ['https://robin-reach.s3.eu-north-1.amazonaws.com/launch.png'],
    social_profiles: [
      {
        ...profile,
        status: 'published',
        remote_post_id: '1234567890',
        remote_url: 'https://www.facebook.com/acme/posts/1234567890',
        failure_reason: null,
      },
    ],
    summary: { total: 1, published: 1, failed: 0 },
  };
  const failedProfile = {
    ...profile,
    status: 'failed',
    remote_post_id: null,
    remote_url: null,
    failure_reason: 'The connection to Facebook has expired.',
  };
  const approval = {
    id: 12,
    status: 'approved',
    decided_by: 'Jane Doe',
    via: 'approval_link',
    notes: null,
    decided_at: '2026-11-02T19:44:29Z',
  };
  const approvalPost = {
    id: 1458,
    status: 'scheduled',
    content: post.content,
    publish_time: post.publish_time,
    timezone: post.timezone,
    labels: post.labels,
    social_profiles: [profile],
  };
  return [
    {
      name: 'post_published',
      displayName: 'Post Published',
      event: 'post.published',
      when: 'a post went out on every social profile it was meant for',
      data: { post },
    },
    {
      name: 'post_partially_published',
      displayName: 'Post Partially Published',
      event: 'post.partially_published',
      when: 'a post went out on some social profiles and failed on others',
      note: 'Social Profiles lists each profile with its status and failure reason.',
      data: {
        post: {
          ...post,
          status: 'incomplete',
          social_profiles: [...post.social_profiles, { ...failedProfile, id: 38, name: 'Acme Instagram', platform: 'instagram' }],
          summary: { total: 2, published: 1, failed: 1 },
        },
      },
    },
    {
      name: 'post_failed',
      displayName: 'Post Failed',
      event: 'post.failed',
      when: 'a post failed on every social profile it was meant for',
      note: 'Social Profiles lists each profile with its failure reason.',
      data: { post: { ...post, status: 'failed', social_profiles: [failedProfile], summary: { total: 1, published: 0, failed: 1 } } },
    },
    {
      name: 'post_approved',
      displayName: 'Post Approved',
      event: 'post.approved',
      when: 'a post waiting for approval is approved, in the dashboard or through an approval link',
      data: { approval, post: approvalPost },
    },
    {
      name: 'post_rejected',
      displayName: 'Post Rejected',
      event: 'post.rejected',
      when: 'a post waiting for approval is rejected',
      note: 'Approval Notes holds the reason.',
      data: {
        approval: { ...approval, status: 'rejected', notes: 'Please use the new logo.' },
        post: { ...approvalPost, status: 'rejected' },
      },
    },
    {
      name: 'comment_received',
      displayName: 'New Comment',
      event: 'comment.received',
      when: 'someone else comments on a connected social profile',
      note: 'Comments by the connected account itself are never sent. YouTube comments arrive once a day. Give Reply With Thread ID to Reply to Comment or Review to answer.',
      data: {
        social_profile: profile,
        post: { id: 1458, remote_url: 'https://www.facebook.com/acme/posts/1234567890' },
        thread: { id: 91, platform: 'facebook', post_external_id: '1234567890' },
        comment: {
          id: 502,
          external_id: 'fb:37:1234567890_987',
          parent_external_id: null,
          is_reply: false,
          content: 'Love this! When does it ship?',
          attachment_url: null,
          attachment_type: null,
          posted_at: '2026-11-02T19:44:20Z',
        },
        author,
        reply_with: { thread_id: 91, reply_to_comment_id: 'fb:37:1234567890_987' },
      },
    },
    {
      name: 'review_received',
      displayName: 'New Review',
      event: 'review.received',
      when: 'a connected Google Business Profile gets a new review',
      note: 'Reviews arrive 6 to 24 hours after they are written.',
      data: {
        social_profile: { id: 40, name: 'Acme Store', platform: 'google_profile' },
        thread: { id: 92, platform: 'google_profile' },
        review: {
          id: 77,
          external_id: 'accounts/1/locations/2/reviews/3',
          rating: 5,
          content: 'Great service and fast delivery.',
          posted_at: '2026-11-02T08:15:00Z',
          has_reply: false,
        },
        author,
        reply_with: { thread_id: 92 },
      },
    },
    {
      name: 'message_received',
      displayName: 'New Direct Message',
      event: 'message.received',
      when: 'a connected Facebook Page gets a direct message',
      note: 'Facebook lets the Page reply until Reply Window Closes At, 24 hours later.',
      data: {
        social_profile: profile,
        thread: { id: 93, platform: 'facebook', kind: 'message' },
        message: {
          id: 610,
          external_id: 'm_abc123',
          content: 'Hi, are you open on Sunday?',
          attachment_url: null,
          attachment_type: null,
          posted_at: '2026-11-02T19:44:20Z',
        },
        author,
        reply_window_closes_at: '2026-11-03T19:44:20Z',
        reply_with: { thread_id: 93 },
      },
    },
  ];
}

type RobinreachEvent = {
  name: string;
  displayName: string;
  event: string;
  when: string;
  note?: string;
  data: Record<string, unknown>;
};
