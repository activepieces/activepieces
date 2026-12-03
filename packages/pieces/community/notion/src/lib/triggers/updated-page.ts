import {
  createTrigger,
  isNil,
  Store,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { isFullPage } from '@notionhq/client';
import { PageObjectResponse } from '@notionhq/client/build/src/api-endpoints';
import { getPages, NotionAuthValue } from '../common';
import { notionAuth } from '../auth';
import { updatedPageTriggerOutputSchema } from '../output-schemas';
import { enrichPage } from '../common/enrich-page';
import { CheckpointItem, notionCheckpoint } from '../common/checkpoint';
import { notionDatabasePolling } from '../common/database-polling';

export const updatedPage = createTrigger({
  auth: notionAuth,
  name: 'updated_page',
  classification: 'READ',
  displayName: 'Updated Page',
  description: 'Triggers when any page shared with the integration is edited.',
  aiMetadata: {
    description:
      'Fires whenever any page shared with the integration in the Notion workspace is modified, emitting the updated page. Use to track content changes workspace-wide rather than within a single database or page.',
  },
  props: {},
  outputSchema: updatedPageTriggerOutputSchema,
  sampleData: {
    object: 'page',
    id: '1a8fa248-94e2-8120-8ccc-e464193fe999',
    title: 'Notes: Meeting Feb 25, 2025 at 09:28 GMT+03:00',
    property_values: {
      'Last Edited Time': '2026-06-26T15:56:00.000Z',
      'Created By': 'Activepieces',
      Created: '2025-02-28T13:25:00.000Z',
      Type: 'Ad Hoc',
      Participants: 'Jane Doe',
      Name: 'Notes: Meeting Feb 25, 2025 at 09:28 GMT+03:00',
    },
    url: 'https://app.notion.com/p/Notes-Meeting-Feb-25-2025-at-09-28-GMT-03-00-1a8fa24894e281208ccce464193fe999',
    public_url: null,
    created_time: '2025-02-28T13:25:00.000Z',
    last_edited_time: '2026-06-26T15:56:00.000Z',
    created_by: {
      object: 'user',
      id: '1a8fa248-94e2-81d5-9ba3-00274355c726',
    },
    last_edited_by: {
      object: 'user',
      id: '1a8fa248-94e2-81d5-9ba3-00274355c726',
    },
    cover: null,
    icon: null,
    parent: {
      type: 'database_id',
      database_id: '1a8fa248-94e2-80fa-8798-f9c67ea7ba28',
    },
    in_trash: false,
    is_archived: false,
    is_locked: false,
    archived: false,
    properties: {
      'Last Edited Time': {
        id: '0AiB',
        type: 'last_edited_time',
        last_edited_time: '2026-06-26T15:56:00.000Z',
      },
      'Created By': {
        id: 'F%5D)%3F',
        type: 'created_by',
        created_by: {
          object: 'user',
          id: '1a8fa248-94e2-81d5-9ba3-00274355c726',
          name: 'Activepieces',
          avatar_url:
            'https://s3-us-west-2.amazonaws.com/public.notion-static.com/5d61a7cb-299e-46d7-9d21-c8d77b1aab18/256x256logo.svg',
          type: 'bot',
          bot: {},
        },
      },
      Created: {
        id: 'Ird4',
        type: 'created_time',
        created_time: '2025-02-28T13:25:00.000Z',
      },
      Type: {
        id: '_%7B%5C7',
        type: 'select',
        select: {
          id: '1747fcca-8207-42c8-802f-fd43965c016a',
          name: 'Ad Hoc',
          color: 'orange',
        },
      },
      Participants: {
        id: 'b%3AeA',
        type: 'people',
        people: [
          {
            object: 'user',
            id: 'eb85488e-97f8-46d2-85fa-49b87bc1037d',
            name: 'Jane Doe',
            avatar_url: null,
            type: 'person',
            person: {
              email: 'jane@example.com',
              email_verified: true,
            },
          },
        ],
      },
      Name: {
        id: 'title',
        type: 'title',
        title: [
          {
            type: 'text',
            text: {
              content: 'Notes: Meeting Feb 25, 2025 at 09:28 GMT+03:00',
              link: null,
            },
            annotations: {
              bold: false,
              italic: false,
              strikethrough: false,
              underline: false,
              code: false,
              color: 'default',
            },
            plain_text: 'Notes: Meeting Feb 25, 2025 at 09:28 GMT+03:00',
            href: null,
          },
        ],
      },
    },
  },

  type: TriggerStrategy.POLLING,
  async test(ctx) {
    const pages = await getPages(ctx.auth);
    return pages.filter(isFullPage).slice(0, SAMPLE_SIZE).map(enrichPage);
  },
  async onEnable(ctx) {
    await enable({
      auth: ctx.auth,
      store: ctx.store,
      isRepublish: ctx.isRepublish,
    });
  },
  async onDisable() {
    return;
  },
  async run(ctx) {
    const checkpoint = await notionCheckpoint.load({ store: ctx.store });
    if (isNil(checkpoint)) {
      await enable({ auth: ctx.auth, store: ctx.store });
      return [];
    }
    const { fresh, checkpoint: advanced } = notionCheckpoint.advance({
      checkpoint,
      items: await editedSince({ auth: ctx.auth, since: checkpoint.since }),
    });
    await notionCheckpoint.save({ store: ctx.store, checkpoint: advanced });
    return fresh.map((item) => item.data);
  },
});

async function enable({
  auth,
  store,
  isRepublish,
}: {
  auth: NotionAuthValue;
  store: Store;
  isRepublish?: boolean;
}): Promise<void> {
  await notionCheckpoint.enable({
    store,
    isRepublish,
    fetchLatest: async () => {
      const [latest] = (await getPages(auth)).filter(isFullPage).map(toItem);
      if (isNil(latest) || notionCheckpoint.isSettled(latest.time)) {
        return isNil(latest) ? [] : [latest];
      }
      return editedSince({ auth, since: latest.time });
    },
  });
}

async function editedSince({
  auth,
  since,
}: {
  auth: NotionAuthValue;
  since: number;
}): Promise<CheckpointItem[]> {
  const pages = await getPages(auth, { editedSince: new Date(since) });
  return pages
    .filter(isFullPage)
    .map(toItem)
    .filter((item) => item.time >= since);
}

function toItem(page: PageObjectResponse): CheckpointItem {
  return notionDatabasePolling.toItem({ page, timestamp: 'last_edited_time' });
}

const SAMPLE_SIZE = 5;
