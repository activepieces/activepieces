import { createTrigger, isNil, Property, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { bitlyAuth } from '../common/auth';
import { bitlyApiCall, BitlyAuthProps, requireGuid } from '../common/client';
import { groupGuid } from '../common/props';
import { BitlyLink, BitlyPagination, newBitlinkOutputSchema } from '../common/schemas';

export const newBitlinkCreatedTrigger = createTrigger({
  auth: bitlyAuth,
  name: 'new_bitlink_created',
  classification: 'READ',
  displayName: 'New Bitlink Created',
  description: 'Fires when a new Bitlink is created in the selected group.',
  aiMetadata: {
    description: 'Fires when a new Bitlink appears in the selected group, detected by polling. Represents a newly created short link, optionally narrowed to those whose title or tags match a filter and optionally including archived links.',
  },
  type: TriggerStrategy.POLLING,
  outputSchema: newBitlinkOutputSchema,
  props: {
    pollingInterval: Property.StaticDropdown({
      displayName: 'Polling Interval',
      description: 'Not used. Activepieces sets how often Bitly is checked.',
      advanced: true,
      required: false,
      defaultValue: '5',
      options: {
        disabled: false,
        options: [
          { label: 'Every 1 minute', value: '1' },
          { label: 'Every 5 minutes', value: '5' },
          { label: 'Every 15 minutes', value: '15' },
          { label: 'Every 30 minutes', value: '30' },
          { label: 'Every hour', value: '60' },
        ],
      },
    }),
    
    group_guid: groupGuid,
    
    titleFilter: Property.ShortText({
      displayName: 'Title Contains',
      description: 'Match text in the title.',
      required: false,
      width: 'half',
    }),
    
    tagFilter: Property.ShortText({
      displayName: 'Tag Contains',
      description: 'Match text in a tag.',
      required: false,
      width: 'half',
    }),
    
    includeArchived: Property.Checkbox({
      displayName: 'Include Archived Bitlinks',
      description: 'Also watch Bitlinks that are archived.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Source',
      icon: 'send',
      props: ['group_guid'],
    },
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['titleFilter', 'tagFilter', 'includeArchived'],
    },
  ],

  async onEnable(context) {
    if (context.isRepublish && (await hasSavedState({ store: context.store }))) {
      return;
    }
    const guid = requireGuid({ value: context.propsValue.group_guid, label: 'Group' });
    const links = await fetchBaseline({ auth: context.auth.props, guid });
    await context.store.put<PollState>(STATE_KEY, nextState({ previous: undefined, links }));
  },

  async onDisable(context) {
    if (context.isRepublish) {
      return;
    }
    await context.store.delete(STATE_KEY);
    await deleteOldStates({ store: context.store });
  },

  async run(context) {
    const { titleFilter, tagFilter, includeArchived } = context.propsValue;
    const guid = requireGuid({ value: context.propsValue.group_guid, label: 'Group' });
    const state = await context.store.get<PollState>(STATE_KEY);
    const { fresh, newState } = state
      ? await pollSinceCheckpoint({ auth: context.auth.props, guid, state })
      : await pollFromOldState({ auth: context.auth.props, guid, oldState: await readOldState({ store: context.store }) });
    await context.store.put<PollState>(STATE_KEY, newState);
    if (!state) {
      await deleteOldStates({ store: context.store });
    }
    const detectedAt = new Date().toISOString();
    return filterLinks({ links: fresh, titleFilter, tagFilter, includeArchived: includeArchived === true })
      .sort((a, b) => createdSeconds(a) - createdSeconds(b))
      .map((link) => toTriggerItem({ link, detectedAt }));
  },

  async test(context) {
    const guid = requireGuid({ value: context.propsValue.group_guid, label: 'Group' });
    const response = await bitlyApiCall<{ links?: BitlyLink[] }>({
      auth: context.auth.props,
      method: HttpMethod.GET,
      resourceUri: `/groups/${guid}/bitlinks`,
      query: { size: 5, archived: context.propsValue.includeArchived ? 'both' : 'off' },
      operation: 'list Bitlinks',
    });
    const detectedAt = new Date().toISOString();
    return (response.links ?? []).map((link) => toTriggerItem({ link, detectedAt }));
  },

  sampleData: {
    id: 'bit.ly/3XYZ123',
    link: 'https://bit.ly/3XYZ123',
    longUrl: 'https://example.com/marketing-campaign-landing-page',
    title: 'Marketing Campaign Landing Page',
    tags: ['marketing', 'campaign', '2025'],
    isArchived: false,
    createdAt: '2025-01-15T09:30:00+0000',
    modifiedAt: '2025-01-15T09:30:00+0000',
    customBitlinks: [],
    references: {
      group: 'Ba1bc23dE4F',
    },
    rawLinkData: {
      id: 'bit.ly/3XYZ123',
      link: 'https://bit.ly/3XYZ123',
      long_url: 'https://example.com/marketing-campaign-landing-page',
      title: 'Marketing Campaign Landing Page',
      tags: ['marketing', 'campaign', '2025'],
      archived: false,
      created_at: '2025-01-15T09:30:00+0000',
      modified_at: '2025-01-15T09:30:00+0000',
      custom_bitlinks: [],
      references: {
        group: 'Ba1bc23dE4F',
      },
    },
    triggerInfo: {
      detectedAt: '2025-01-15T09:30:00.000Z',
      source: 'bitly',
      type: 'new_bitlink',
    },
  },
});

async function pollSinceCheckpoint({
  auth,
  guid,
  state,
}: {
  auth: BitlyAuthProps;
  guid: string;
  state: PollState;
}): Promise<{ fresh: BitlyLink[]; newState: PollState }> {
  const links = await fetchAllSince({ auth, guid, createdAfter: Math.max(0, state.checkpoint - OVERLAP_SECONDS) });
  const fresh = links.filter((link) => state.seen[link.id] === undefined);
  return { fresh, newState: nextState({ previous: state, links }) };
}

async function pollFromOldState({
  auth,
  guid,
  oldState,
}: {
  auth: BitlyAuthProps;
  guid: string;
  oldState: OldState | undefined;
}): Promise<{ fresh: BitlyLink[]; newState: PollState }> {
  if (oldState === undefined) {
    const links = await fetchBaseline({ auth, guid });
    return { fresh: [], newState: nextState({ previous: undefined, links }) };
  }
  const known = new Set(oldState.ids);
  const links =
    oldState.createdAtSeconds === undefined
      ? await fetchBackToKnown({ auth, guid, known })
      : await fetchAllSince({ auth, guid, createdAfter: Math.max(0, oldState.createdAtSeconds - OVERLAP_SECONDS) });
  const seenBefore = links.filter((link) => known.has(link.id));
  const boundary = oldState.createdAtSeconds ?? newestCreatedSeconds(seenBefore);
  const wasFullPage = seenBefore.length === 0 && oldState.ids.length >= OLD_PAGE_SIZE && oldState.createdAtSeconds === undefined;
  const fresh = wasFullPage ? [] : links.filter((link) => !known.has(link.id) && createdSeconds(link) >= boundary);
  return { fresh, newState: nextState({ previous: undefined, links }) };
}

async function fetchBackToKnown({ auth, guid, known }: { auth: BitlyAuthProps; guid: string; known: Set<string> }): Promise<BitlyLink[]> {
  const pages: BitlyLink[][] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { links, nextCursor } = await fetchPage({ auth, guid, cursor });
    pages.push(links);
    const collected = pages.flat();
    const newestKnown = newestCreatedSeconds(collected.filter((link) => known.has(link.id)));
    const windowStart = Math.min(newestKnown, newestCreatedSeconds(collected) - OVERLAP_SECONDS);
    const reachedKnown = newestKnown > 0 && links.some((link) => createdSeconds(link) < windowStart);
    cursor = nextCursor;
    if (reachedKnown || !cursor) {
      break;
    }
  }
  return pages.flat();
}

async function fetchBaseline({ auth, guid }: { auth: BitlyAuthProps; guid: string }): Promise<BitlyLink[]> {
  const { links, nextCursor } = await fetchPage({ auth, guid });
  if (!nextCursor) {
    return links;
  }
  const windowStart = Math.max(0, newestCreatedSeconds(links) - OVERLAP_SECONDS);
  return [...links, ...(await fetchAllSince({ auth, guid, createdAfter: windowStart }))];
}

async function readOldState({ store }: { store: Store }): Promise<OldState | undefined> {
  const pollState = await store.get<{ ids: string[]; createdAt?: number }>(OLD_POLL_STATE_KEY);
  if (!isNil(pollState)) {
    const createdAt = pollState.createdAt;
    return { ids: pollState.ids, createdAtSeconds: isNil(createdAt) ? undefined : Math.floor(createdAt / 1000) };
  }
  const ids = await store.get<string[]>(OLD_IDS_KEY);
  return isNil(ids) ? undefined : { ids, createdAtSeconds: undefined };
}

async function hasSavedState({ store }: { store: Store }): Promise<boolean> {
  return !isNil(await store.get<PollState>(STATE_KEY)) || (await readOldState({ store })) !== undefined;
}

async function deleteOldStates({ store }: { store: Store }): Promise<void> {
  await store.delete(OLD_POLL_STATE_KEY);
  await store.delete(OLD_IDS_KEY);
}

async function fetchAllSince({
  auth,
  guid,
  createdAfter,
}: {
  auth: BitlyAuthProps;
  guid: string;
  createdAfter: number;
}): Promise<BitlyLink[]> {
  const pages: BitlyLink[][] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { links, nextCursor } = await fetchPage({ auth, guid, createdAfter, cursor });
    pages.push(links);
    cursor = nextCursor;
    if (!cursor) {
      return pages.flat();
    }
  }
  return pages.flat();
}

async function fetchPage({
  auth,
  guid,
  createdAfter = 0,
  cursor,
}: {
  auth: BitlyAuthProps;
  guid: string;
  createdAfter?: number;
  cursor?: string;
}): Promise<{ links: BitlyLink[]; nextCursor: string | undefined }> {
  const response = await bitlyApiCall<{ links?: BitlyLink[]; pagination?: BitlyPagination }>({
    auth,
    method: HttpMethod.GET,
    resourceUri: `/groups/${guid}/bitlinks`,
    query: { size: PAGE_SIZE, archived: 'both', created_after: createdAfter > 0 ? createdAfter : undefined, search_after: cursor },
    operation: 'list Bitlinks',
  });
  return { links: response.links ?? [], nextCursor: response.pagination?.search_after || undefined };
}

function nextState({ previous, links }: { previous: PollState | undefined; links: BitlyLink[] }): PollState {
  const checkpoint = Math.max(previous?.checkpoint ?? 0, newestCreatedSeconds(links));
  const windowStart = checkpoint - OVERLAP_SECONDS;
  const merged: Record<string, number> = {
    ...(previous?.seen ?? {}),
    ...Object.fromEntries(links.map((link) => [link.id, createdSeconds(link)])),
  };
  const seen = Object.fromEntries(Object.entries(merged).filter(([, created]) => created >= windowStart));
  return { checkpoint, seen };
}

function filterLinks({
  links,
  titleFilter,
  tagFilter,
  includeArchived,
}: {
  links: BitlyLink[];
  titleFilter: string | undefined;
  tagFilter: string | undefined;
  includeArchived: boolean;
}): BitlyLink[] {
  const title = titleFilter?.trim().toLowerCase();
  const tag = tagFilter?.trim().toLowerCase();
  return links.filter(
    (link) =>
      (includeArchived || link.archived !== true) &&
      (!title || (link.title ?? '').toLowerCase().includes(title)) &&
      (!tag || (link.tags ?? []).some((t) => t.toLowerCase().includes(tag)))
  );
}

function newestCreatedSeconds(links: BitlyLink[]): number {
  return links.reduce((max, link) => Math.max(max, createdSeconds(link)), 0);
}

function createdSeconds(link: BitlyLink): number {
  if (!link.created_at) {
    return 0;
  }
  const iso = link.created_at.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000);
}

function toTriggerItem({ link, detectedAt }: { link: BitlyLink; detectedAt: string }) {
  return {
    id: link.id,
    link: link.link,
    longUrl: link.long_url,
    title: link.title,
    tags: link.tags ?? [],
    isArchived: link.archived,
    createdAt: link.created_at,
    modifiedAt: link.modified_at,
    customBitlinks: link.custom_bitlinks ?? [],
    references: { group: link.references?.group },
    rawLinkData: link,
    triggerInfo: { detectedAt, source: 'bitly', type: 'new_bitlink' },
  };
}

const STATE_KEY = 'bitly-new-bitlink-state';
const OLD_POLL_STATE_KEY = 'bitly-new-bitlink-poll-state';
const OLD_IDS_KEY = 'bitly-last-bitlink-ids';
const OLD_PAGE_SIZE = 50;
const PAGE_SIZE = 100;
const MAX_PAGES = 20;
const OVERLAP_SECONDS = 120;

type PollState = {
  checkpoint: number;
  seen: Record<string, number>;
};

type OldState = {
  ids: string[];
  createdAtSeconds: number | undefined;
};
