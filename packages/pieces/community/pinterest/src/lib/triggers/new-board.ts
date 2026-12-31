import {
  createTrigger,
  TriggerStrategy,
  Property,
} from '@activepieces/pieces-framework';
import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { readListPages } from '../common';
import { pinterestAuth } from '../common/auth';
import { pollCheckpoint } from '../common/checkpoint';
import { adAccountIdDropdown } from '../common/props';
import { newBoardTriggerOutputSchema } from '../output-schemas';

async function readBoards({
  accessToken,
  adAccountId,
  privacy,
}: {
  accessToken: string;
  adAccountId: string | undefined;
  privacy: string | undefined;
}): Promise<Record<string, unknown>[]> {
  const { items, complete } = await readListPages({
    accessToken,
    path: '/boards',
    params: {
      ad_account_id: adAccountId,
      privacy: privacy === 'ALL' ? undefined : privacy,
    },
    maxPages: MAX_PAGES,
  });

  if (!complete) {
    throw new Error(
      'New Board can check up to 5,000 boards, and this account has more. Set Privacy to check fewer boards.'
    );
  }
  return items;
}

export const newBoard = createTrigger({
  auth: pinterestAuth,
  name: 'newBoard',
  classification: 'READ',
  outputSchema: newBoardTriggerOutputSchema,
  displayName: 'New Board',
  description: 'Fires when a new board is created in the account.',
  aiMetadata: {
    description:
      "Fires when a new board is created in the authenticated Pinterest account, emitting the board record. Every check reads all the account's boards, up to 5,000, and compares their creation time with the last check, optionally filtered by privacy. Renaming or editing a board does not fire it.",
  },
  props: {
    ad_account_id: adAccountIdDropdown,
    privacy_filter: Property.StaticDropdown({
      displayName: 'Privacy',
      required: false,
      options: {
        options: [
          { label: 'All', value: 'ALL' },
          { label: 'Public', value: 'PUBLIC' },
          { label: 'Protected', value: 'PROTECTED' },
          { label: 'Secret', value: 'SECRET' },
          { label: 'Public and Secret', value: 'PUBLIC_AND_SECRET' },
        ],
      },
      description: 'Only boards with this privacy fire the trigger.',
    }),
    page_size: Property.Number({
      displayName: 'Page Size',
      required: false,
      description: 'No longer used. Every board is read.',
      display: 'stepper',
      min: 1,
      max: 250,
      step: 1,
      defaultValue: 25,
      advanced: true,
    }),
  },
  sampleData: {
    id: '549755885175',
    created_at: '2020-01-01T20:10:40-00:00',
    board_pins_modified_at: '2020-01-01T20:10:40-00:00',
    name: 'Summer Recipes',
    description: 'My favorite summer recipes',
    collaborator_count: 17,
    pin_count: 5,
    follower_count: 13,
    media: {
      image_cover_url:
        'https://i.pinimg.com/400x300/fd/cd/d5/fdcdd5a6d8a80824add0d054125cd957.jpg',
      pin_thumbnail_urls: [
        'https://i.pinimg.com/150x150/b4/57/10/b45710f1ede96af55230f4b43935c4af.jpg',
        'https://i.pinimg.com/150x150/dd/ff/46/ddff4616e39c1935cd05738794fa860e.jpg',
        'https://i.pinimg.com/150x150/84/ac/59/84ac59b670ccb5b903dace480a98930c.jpg',
        'https://i.pinimg.com/150x150/4c/54/6f/4c546f521be85e30838fb742bfff6936.jpg',
      ],
    },
    owner: {
      username: 'sample_username',
    },
    privacy: 'PUBLIC',
    is_ads_only: false,
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    const { ad_account_id, privacy_filter } = context.propsValue;
    const boards = await readBoards({
      accessToken: getAccessTokenOrThrow(context.auth),
      adAccountId: ad_account_id,
      privacy: privacy_filter,
    });
    return pollCheckpoint.newestFirst(boards).slice(0, SAMPLE_SIZE);
  },
  async onEnable(context) {
    const { store, isRepublish } = context;
    if (isRepublish && (await pollCheckpoint.canContinue({ store }))) {
      return;
    }
    await pollCheckpoint.start({ store });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const { store } = context;
    const { ad_account_id, privacy_filter } = context.propsValue;
    const keys = pollCheckpoint.LAST_POLL_KEYS;
    const checkpoint =
      (await pollCheckpoint.read({ store, keys })) ??
      (await pollCheckpoint.start({ store }));

    const boards = pollCheckpoint.toDatedItems(
      await readBoards({
        accessToken: getAccessTokenOrThrow(context.auth),
        adAccountId: ad_account_id,
        privacy: privacy_filter,
      })
    );
    const newBoards = boards.filter((item) =>
      pollCheckpoint.isNew({ item, checkpoint })
    );

    await pollCheckpoint.save({
      store,
      keys,
      checkpoint: pollCheckpoint.advance({ checkpoint, items: boards }),
    });
    return pollCheckpoint.newestFirst(newBoards.map(({ data }) => data));
  },
});

const MAX_PAGES = 20;
const SAMPLE_SIZE = 5;
