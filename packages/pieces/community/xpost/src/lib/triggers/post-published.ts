import { xpostStatusTrigger } from '../common/status-trigger';

export const postPublished = xpostStatusTrigger.statusTrigger({
  name: 'post_published',
  displayName: 'Post Published',
  description: 'Triggers when a post goes out on at least one account, with the link to each live post.',
  aiDescription:
    'Fires once per xpost post when it publishes — fully (status posted) or on some accounts only (status partial). The payload carries each account\'s live link.',
  statuses: ['posted', 'partial'],
  sampleData: {
    id: '0d9e6a1c-5b7e-4c39-9a41-2f8f3e6b1a20',
    status: 'posted',
    caption: 'Our spring collection is live!',
    scheduled_at: '2026-12-01T09:00:00.000Z',
    publishes: 'at_time',
    created_at: '2026-11-30T14:12:03.000Z',
    written_by: 'human',
    media_count: 1,
    taken_down: false,
    approval_url: null,
    post_page_url: 'https://xpost.to/approve/0d9e6a1c.1764579600000.9f3a',
    post_urls: 'https://x.com/somebody/status/1863000000000000000, https://www.linkedin.com/feed/update/urn:li:share:7270000000000000000',
    failed_platforms: '',
    deliveries: [
      {
        delivery_id: '7b1c2d3e-4f50-4a6b-8c9d-0e1f2a3b4c5d',
        platform: 'x',
        username: 'somebody',
        status: 'success',
        post_url: 'https://x.com/somebody/status/1863000000000000000',
        posted_at: '2026-12-01T09:00:21.000Z',
        attempts: 1,
        error: null,
        error_code: null,
        note: null,
        taken_down_at: null,
      },
    ],
  },
});
