import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { alttextifyAuth } from '../common/auth';
import { alttextifyApi, AlttextifyImage, NormalizedImage, normalizeImage } from '../common/client';
import { alttextifySchemas } from '../common/schemas';

const STATE_KEY = 'alttextify_new_alt_text_state';
const PAGE_SIZE = 100;
const MAX_SCAN_PAGES = 100;
const MAX_ITEMS_PER_POLL = 100;
const SCAN_TIME_BUDGET_MS = 30_000;
const MAX_SEEN_IDS = 20_000;

async function fetchPage({ apiKey, page, limit }: { apiKey: string; page: number; limit: number }): Promise<AlttextifyImage[]> {
  const items = await alttextifyApi.request<AlttextifyImage[]>({
    apiKey,
    method: HttpMethod.GET,
    path: '/image',
    query: { page: String(page), limit: String(limit) },
    operation: 'list images',
  });
  return Array.isArray(items) ? items : [];
}

function createdMs(image: AlttextifyImage): number | undefined {
  if (typeof image.created_at !== 'string') return undefined;
  const ms = Date.parse(image.created_at);
  return Number.isNaN(ms) ? undefined : ms;
}

async function collectNewImages({ apiKey, state }: { apiKey: string; state: PollState }): Promise<PollResult> {
  const seen = new Set(state.seenIds);
  const scanned = new Map<string, number>();
  const candidates: { ms: number; image: AlttextifyImage }[] = [];
  const startPage = state.resumePage ?? 1;
  const startedAt = Date.now();
  let topMs: number | undefined;
  let lastPage = startPage;
  let finished = false;
  for (let page = startPage; page < startPage + MAX_SCAN_PAGES; page++) {
    lastPage = page;
    const items = await fetchPage({ apiKey, page, limit: PAGE_SIZE });
    let reachedCursor = false;
    for (const item of items) {
      const ms = createdMs(item);
      if (ms === undefined || !item.asset_id) continue;
      if (ms < state.cursorMs) {
        reachedCursor = true;
        continue;
      }
      if (topMs === undefined) topMs = ms;
      if (scanned.has(item.asset_id)) continue;
      scanned.set(item.asset_id, ms);
      if (!seen.has(item.asset_id)) candidates.push({ ms, image: item });
    }
    if (reachedCursor || items.length < PAGE_SIZE) {
      finished = true;
      break;
    }
    if (Date.now() - startedAt >= SCAN_TIME_BUDGET_MS) break;
  }

  const picked = [...candidates].sort((a, b) => a.ms - b.ms).slice(0, MAX_ITEMS_PER_POLL);
  const items = picked.map((entry) => normalizeImage(entry.image));
  const seenAfter = [...state.seenIds, ...picked.map((entry) => entry.image.asset_id)].slice(-MAX_SEEN_IDS);
  const allPicked = picked.length === candidates.length;
  const chainTopMs = startPage > 1 ? state.chainTopMs : undefined;
  if (!finished) {
    const nextChainTopMs = allPicked ? chainTopMs ?? topMs : undefined;
    return {
      items,
      state: withResume({
        state: { cursorMs: state.cursorMs, seenIds: seenAfter, chainTopMs: nextChainTopMs },
        resumePage: Math.max(startPage + 1, lastPage),
      }),
    };
  }
  if (!allPicked) {
    return { items, state: withResume({ state: { cursorMs: state.cursorMs, seenIds: seenAfter }, resumePage: startPage }) };
  }
  const clearedTopMs = chainTopMs ?? topMs;
  const newCursor = clearedTopMs === undefined ? state.cursorMs : Math.max(state.cursorMs, clearedTopMs);
  const keptIds = seenAfter.filter((id) => {
    const ms = scanned.get(id);
    if (ms === undefined) return startPage > 1;
    return ms >= newCursor;
  });
  return { items, state: { cursorMs: newCursor, seenIds: [...new Set(keptIds)] } };
}

function withResume({ state, resumePage }: { state: PollState; resumePage: number | undefined }): PollState {
  const base = { cursorMs: state.cursorMs, seenIds: state.seenIds };
  if (resumePage === undefined || resumePage <= 1) return base;
  return state.chainTopMs === undefined ? { ...base, resumePage } : { ...base, resumePage, chainTopMs: state.chainTopMs };
}

async function seedState({ apiKey }: { apiKey: string }): Promise<PollState> {
  let newestMs: number | undefined;
  const seenIds: string[] = [];
  for (let page = 1; page <= MAX_SCAN_PAGES; page++) {
    const items = await fetchPage({ apiKey, page, limit: PAGE_SIZE });
    let passedNewest = false;
    for (const item of items) {
      const ms = createdMs(item);
      if (ms === undefined || !item.asset_id) continue;
      if (newestMs === undefined) newestMs = ms;
      if (ms === newestMs) {
        seenIds.push(item.asset_id);
      } else if (ms < newestMs) {
        passedNewest = true;
        break;
      }
    }
    if (passedNewest || items.length < PAGE_SIZE) break;
  }
  return newestMs === undefined ? { cursorMs: Date.now(), seenIds: [] } : { cursorMs: newestMs, seenIds };
}

export const newAltTextGeneratedTrigger = createTrigger({
  auth: alttextifyAuth,
  name: 'new-alt-text-generated',
  displayName: 'New Alt Text Generated',
  classification: 'READ',
  description: 'Triggers when alt text is generated for a new image in your AltTextify account.',
  aiMetadata: {
    description:
      'Fires once for each new image record created in the AltTextify account, from this piece, the AltTextify app or any other API client. Polls the image list and emits the image with its asset_id, alt_text and created_at. Emits at most 100 images per poll, oldest first within the poll; the rest follow on the next polls. A large backlog is read over several polls without skipping images; above 20,000 new images some may be delivered twice.',
  },
  props: {},
  type: TriggerStrategy.POLLING,
  outputSchema: alttextifySchemas.image,
  sampleData: {
    asset_id: 'kcvqngg6d',
    alt_text: 'A golden retriever running across a grassy park on a sunny day.',
    alt_texts: ['A golden retriever running across a grassy park on a sunny day.'],
    image_source: '3f6c2a8e-5d1b-4c7a-9e2f-1a2b3c4d5e6f.webp',
    tag: null,
    created_at: '2025-03-21T08:39:29.751Z',
    status: null,
  },
  async onEnable(context) {
    if (context.isRepublish) {
      const existing = await context.store.get<PollState>(STATE_KEY);
      if (existing) return;
    }
    const state = await seedState({ apiKey: context.auth.secret_text });
    await context.store.put<PollState>(STATE_KEY, state);
  },
  async onDisable() {
    return;
  },
  async test(context) {
    const items = await fetchPage({ apiKey: context.auth.secret_text, page: 1, limit: 5 });
    return items.map((item) => normalizeImage(item));
  },
  async run(context) {
    const stored = await context.store.get<PollState>(STATE_KEY);
    const state: PollState = stored ?? { cursorMs: Date.now(), seenIds: [] };
    const result = await collectNewImages({ apiKey: context.auth.secret_text, state });
    if (!stored || JSON.stringify(result.state) !== JSON.stringify(stored)) {
      await context.store.put<PollState>(STATE_KEY, result.state);
    }
    return result.items;
  },
});

type PollState = {
  cursorMs: number;
  seenIds: string[];
  resumePage?: number;
  chainTopMs?: number;
};

type PollResult = {
  items: NormalizedImage[];
  state: PollState;
};
