import {
  createTrigger,
  TriggerStrategy,
  Property,
  Store,
  isNil,
} from '@activepieces/pieces-framework';
import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import {
  isBookmarkRefused,
  ListPage,
  POLL_BUDGET_MS,
  readListPage,
} from '../common';
import { pinterestAuth } from '../common/auth';
import { Checkpoint, DatedItem, pollCheckpoint } from '../common/checkpoint';
import { adAccountIdDropdown, boardIdDropdown } from '../common/props';
import { newPinOnBoardTriggerOutputSchema } from '../output-schemas';

async function fetchPage({
  accessToken,
  props,
  bookmark,
  deadline,
}: {
  accessToken: string;
  props: SweepProps;
  bookmark: string | undefined;
  deadline: number;
}): Promise<ListPage> {
  const { board_id, ad_account_id, creative_types } = props;
  const searchParams = new URLSearchParams();
  searchParams.append('page_size', PAGE_SIZE.toString());
  if (bookmark) {
    searchParams.append('bookmark', bookmark);
  }
  if (ad_account_id) {
    searchParams.append('ad_account_id', ad_account_id);
  }
  if (creative_types && creative_types.length > 0) {
    creative_types.forEach((type) => {
      searchParams.append('creative_types', type);
    });
  }

  return readListPage({
    accessToken,
    path: `/boards/${board_id}/pins?${searchParams.toString()}`,
    deadline,
  });
}

// Assumes GET /boards/{id}/pins returns newest-first, matching observed
// behaviour; Pinterest's API reference does not document a sort order.
async function sweep({
  accessToken,
  props,
  checkpoint,
  startBookmark,
  carriedNewest,
  deadline,
}: {
  accessToken: string;
  props: SweepProps;
  checkpoint: Checkpoint;
  startBookmark: string | undefined;
  carriedNewest: Checkpoint;
  deadline: number;
}): Promise<SweepResult> {
  const pins = new Map<string, DatedItem>();
  let newest = carriedNewest;
  let bookmark = startBookmark;
  let pageCount = 0;

  for (;;) {
    const page = await fetchPage({ accessToken, props, bookmark, deadline });
    pageCount++;
    bookmark = page.bookmark;

    const items = pollCheckpoint.toDatedItems(page.items);
    newest = pollCheckpoint.advance({ checkpoint: newest, items });
    items
      .filter((item) => pollCheckpoint.isNew({ item, checkpoint }))
      .forEach((item) => pins.set(item.id, item));

    // Everything past this point is already seen, whatever the bookmark says.
    if (
      bookmark === undefined ||
      items.some((item) => isBehind({ item, checkpoint }))
    ) {
      return { pins: [...pins.values()], newest };
    }

    if (
      pageCount >= MAX_PAGES_PER_POLL ||
      deadline - Date.now() < MIN_PAGE_BUDGET_MS
    ) {
      return { pins: [...pins.values()], newest, nextBookmark: bookmark };
    }

    // Rate limiting awareness
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function isBehind({
  item,
  checkpoint,
}: {
  item: DatedItem;
  checkpoint: Checkpoint;
}): boolean {
  return checkpoint.ids === null
    ? item.epoch <= checkpoint.epoch
    : item.epoch < checkpoint.epoch;
}

async function clearPending({ store }: { store: Store }): Promise<void> {
  await store.delete(PENDING_BOOKMARK_KEY);
  await pollCheckpoint.clear({ store, keys: PENDING_KEYS });
}

export const newPinOnBoard = createTrigger({
  auth: pinterestAuth,
  name: 'newPinOnBoard',
  classification: 'READ',
  outputSchema: newPinOnBoardTriggerOutputSchema,
  displayName: 'New Pin on Board',
  description: 'Fires when a new Pin is added to a specific board.',
  aiMetadata: {
    description:
      'Fires when a new Pin is added to a specific board (selected by board_id), emitting the Pin record. Polls that board for Pins created since the last check, optionally filtered by creative type (regular, video, shopping, carousel, idea).',
  },
  props: {
    board_id: boardIdDropdown,
    ad_account_id: adAccountIdDropdown,
    creative_types: Property.StaticMultiSelectDropdown({
      displayName: 'Pin Types',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Regular Pins', value: 'REGULAR' },
          { label: 'Video Pins', value: 'VIDEO' },
          { label: 'Shopping Pins', value: 'SHOPPING' },
          { label: 'Carousel Pins', value: 'CAROUSEL' },
          { label: 'Idea Pins', value: 'IDEA' },
        ],
      },
      description: 'Leave empty to watch every type of Pin.',
    }),
  },
  // One Pin per event: the polling items() returns `data: item` from
  // GET /boards/{board_id}/pins, not the raw { items, bookmark } envelope.
  sampleData: {
    id: '813744226420795884',
    title: 'Summer Recipe',
    description: 'A refreshing summer dish',
    alt_text: 'Plated summer salad',
    link: 'https://www.activepieces.com/',
    board_id: '1145392186421331995',
    board_section_id: null,
    board_owner: { username: 'sample_username' },
    media: {
      media_type: 'image',
      images: {
        '150x150': { width: 150, height: 150, url: 'https://i.pinimg.com/150x150/0d/f6/f1/0df6f1f0bfe7aaca849c1bbc3607a34b.jpg' },
        '400x300': { width: 400, height: 300, url: 'https://i.pinimg.com/400x300/0d/f6/f1/0df6f1f0bfe7aaca849c1bbc3607a34b.jpg' },
        '600x': { width: 600, height: 600, url: 'https://i.pinimg.com/564x/0d/f6/f1/0df6f1f0bfe7aaca849c1bbc3607a34b.jpg' },
        '1200x': { width: 1200, height: 1200, url: 'https://i.pinimg.com/1200x/0d/f6/f1/0df6f1f0bfe7aaca849c1bbc3607a34b.jpg' },
      },
    },
    dominant_color: '#6E7874',
    creative_type: 'REGULAR',
    parent_pin_id: null,
    product_tags: [],
    pin_metrics: null,
    is_owner: true,
    is_standard: true,
    is_product: false,
    is_removable: false,
    has_been_promoted: false,
    created_at: '2020-01-01T20:10:40',
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    const accessToken = getAccessTokenOrThrow(context.auth);
    const deadline = Date.now() + POLL_BUDGET_MS;
    const pins: Record<string, unknown>[] = [];
    let bookmark: string | undefined = undefined;
    let pageCount = 0;

    do {
      const page: ListPage = await fetchPage({
        accessToken,
        props: context.propsValue,
        bookmark,
        deadline,
      });
      pins.push(...page.items);
      bookmark = page.bookmark;
      pageCount++;
    } while (bookmark && pageCount < MAX_SAMPLE_PAGES && pins.length < 5);

    return pollCheckpoint.newestFirst(pins).slice(0, 5);
  },
  async onEnable(context) {
    const { store, isRepublish } = context;
    if (isRepublish && (await pollCheckpoint.canContinue({ store }))) {
      return;
    }
    await pollCheckpoint.start({ store });
    await clearPending({ store });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    const { store, propsValue: props } = context;
    const accessToken = getAccessTokenOrThrow(context.auth);
    const deadline = Date.now() + POLL_BUDGET_MS;
    const keys = pollCheckpoint.LAST_POLL_KEYS;

    // onEnable seeds this; fall back to watching from now rather than failing.
    const checkpoint =
      (await pollCheckpoint.read({ store, keys })) ??
      (await pollCheckpoint.start({ store }));
    const pendingBookmark = await store.get<string>(PENDING_BOOKMARK_KEY);
    const pendingNewest = await pollCheckpoint.read({
      store,
      keys: PENDING_KEYS,
    });

    let result: SweepResult;
    try {
      result = await sweep({
        accessToken,
        props,
        checkpoint,
        startBookmark: pendingBookmark ?? undefined,
        carriedNewest: pendingNewest ?? checkpoint,
        deadline,
      });
    } catch (error) {
      if (isNil(pendingBookmark) || !isBookmarkRefused(error)) {
        throw error;
      }
      result = await sweep({
        accessToken,
        props,
        checkpoint,
        startBookmark: undefined,
        carriedNewest: checkpoint,
        deadline,
      });
    }

    if (result.nextBookmark === undefined) {
      await pollCheckpoint.save({ store, keys, checkpoint: result.newest });
      await clearPending({ store });
    } else {
      // Checkpoint stays put: older pins may still qualify, and advancing now
      // would leave them permanently behind it. Next poll resumes here.
      await store.put(PENDING_BOOKMARK_KEY, result.nextBookmark);
      await pollCheckpoint.save({
        store,
        keys: PENDING_KEYS,
        checkpoint: result.newest,
      });
    }

    return pollCheckpoint.newestFirst(result.pins.map(({ data }) => data));
  },
});

const PAGE_SIZE = 100; // Pinterest's documented max is 250.

// Bounds the requests one poll can make; a larger backlog drains across polls.
const MAX_PAGES_PER_POLL = 10;
const MAX_SAMPLE_PAGES = 10;
const MIN_PAGE_BUDGET_MS = 15_000;

const PENDING_BOOKMARK_KEY = 'pendingBookmark';
const PENDING_KEYS = { epoch: 'pendingMaxEpoch', ids: 'pendingMaxIds' };

type SweepProps = {
  board_id: string;
  ad_account_id?: string;
  creative_types?: string[];
};

type SweepResult = {
  pins: DatedItem[];
  newest: Checkpoint;
  nextBookmark?: string;
};
