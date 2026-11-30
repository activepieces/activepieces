import { xpostStatusTrigger } from '../common/status-trigger';

export const postFailed = xpostStatusTrigger.statusTrigger({
  name: 'post_failed',
  displayName: 'Post Failed',
  description: 'Triggers when a post could not go out on one or more accounts, with the reason for each.',
  aiDescription:
    'Fires once per xpost post that failed everywhere (status failed) or on some accounts (status partial). Each delivery in the payload carries its error.',
  statuses: ['failed', 'partial'],
  sampleData: {
    id: '0d9e6a1c-5b7e-4c39-9a41-2f8f3e6b1a20',
    status: 'partial',
    caption: 'Our spring collection is live!',
    scheduled_at: '2026-12-01T09:00:00.000Z',
    publishes: 'at_time',
    created_at: '2026-11-30T14:12:03.000Z',
    written_by: 'human',
    media_count: 1,
    taken_down: false,
    approval_url: null,
    post_page_url: 'https://xpost.to/approve/0d9e6a1c.1764579600000.9f3a',
    post_urls: 'https://x.com/somebody/status/1863000000000000000',
    failed_platforms: 'instagram',
    deliveries: [
      {
        delivery_id: '8c2d3e4f-5061-4b7c-9d0e-1f2a3b4c5d6e',
        platform: 'instagram',
        username: 'somestudio',
        status: 'failed',
        post_url: null,
        posted_at: null,
        attempts: 3,
        error: 'The Instagram login has expired. Reconnect the account in xpost.',
        error_code: 'auth_expired',
        note: null,
        taken_down_at: null,
      },
    ],
  },
});
