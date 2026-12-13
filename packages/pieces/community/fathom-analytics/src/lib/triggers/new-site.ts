import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { fathomAuth } from '../auth';
import { fathomClient, FathomApiError, FathomSite } from '../common/client';
import { fathomSchemas } from '../common/schemas';

const CURSOR_KEY = 'fathom_new_site_cursor_ids';
const DISABLED_KEY = 'fathom_new_site_disabled';
const LAST_CREATED_KEY = 'fathom_new_site_last_created_at';
const CURSOR_DEPTH = 20;

async function fetchSites({ token, startAfter }: { token: string; startAfter?: string }): Promise<FathomSite[]> {
  return fathomClient.listAll<FathomSite>({
    token,
    path: ['sites'],
    operation: 'list sites',
    cursorOf: (site) => site.id,
    startAfter,
  });
}

function isMissingCursor(error: unknown): boolean {
  return error instanceof FathomApiError && (error.status === 404 || error.status === 400);
}

async function fetchAfter({ token, cursorIds }: { token: string; cursorIds: string[] }): Promise<FathomSite[] | null> {
  if (cursorIds.length === 0) {
    return fetchSites({ token });
  }
  for (const id of [...cursorIds].reverse()) {
    try {
      return await fetchSites({ token, startAfter: id });
    } catch (error) {
      if (!isMissingCursor(error)) {
        throw error;
      }
    }
  }
  return null;
}

function newestCreatedAt({ sites, previous }: { sites: FathomSite[]; previous: string | null }): string | null {
  return sites.reduce<string | null>((newest, site) => (site.created_at && (newest === null || site.created_at > newest) ? site.created_at : newest), previous);
}

function lastIds(sites: FathomSite[]): string[] {
  return sites.slice(-CURSOR_DEPTH).map((site) => site.id);
}

export const newSite = createTrigger({
  auth: fathomAuth,
  name: 'new_site',
  displayName: 'New Site',
  description:
    'Triggers when a new site is added to the Fathom account. Turning it on lists all sites once; each check after that reads only the sites added since the last check, and every API request counts toward your Fathom usage.',
  classification: 'READ',
  aiMetadata: {
    description: 'Fires once for each Fathom Analytics site that appears in the account after the trigger is turned on. The payload is the site object.',
  },
  outputSchema: fathomSchemas.site,
  type: TriggerStrategy.POLLING,
  props: {},
  sampleData: {
    id: 'CDBUGS',
    object: 'site',
    name: 'Acme Inc',
    sharing: 'none',
    timezone: 'Etc/UTC',
    created_at: '2026-11-30 10:00:00',
  },
  async onEnable({ auth, store, isRepublish }) {
    const cursor = await store.get<string[]>(CURSOR_KEY);
    const wasDisabled = (await store.get<boolean>(DISABLED_KEY)) === true;
    await store.delete(DISABLED_KEY);
    if (isRepublish && !wasDisabled && Array.isArray(cursor)) {
      return;
    }
    const sites = await fetchSites({ token: auth.secret_text });
    await store.put(CURSOR_KEY, lastIds(sites));
    await store.put(LAST_CREATED_KEY, newestCreatedAt({ sites, previous: null }));
  },
  async onDisable({ store, isRepublish }) {
    if (!isRepublish) {
      await store.put(DISABLED_KEY, true);
    }
  },
  async test({ auth }) {
    const sites = await fetchSites({ token: auth.secret_text });
    return sites.slice(-5).reverse();
  },
  async run({ auth, store }) {
    const cursor = await store.get<string[]>(CURSOR_KEY);
    const lastCreated = (await store.get<string>(LAST_CREATED_KEY)) ?? null;
    if (!Array.isArray(cursor)) {
      const sites = await fetchSites({ token: auth.secret_text });
      await store.put(CURSOR_KEY, lastIds(sites));
      await store.put(LAST_CREATED_KEY, newestCreatedAt({ sites, previous: lastCreated }));
      return [];
    }
    const after = await fetchAfter({ token: auth.secret_text, cursorIds: cursor });
    if (after === null) {
      // Every remembered site was deleted: fall back to creation time so sites added since the last poll still fire.
      const sites = await fetchSites({ token: auth.secret_text });
      const fresh = lastCreated === null ? [] : sites.filter((site) => typeof site.created_at === 'string' && site.created_at > lastCreated);
      await store.put(CURSOR_KEY, lastIds(sites));
      await store.put(LAST_CREATED_KEY, newestCreatedAt({ sites, previous: lastCreated }));
      return fresh;
    }
    const known = new Set(cursor);
    const fresh = after.filter((site) => !known.has(site.id));
    if (fresh.length > 0) {
      await store.put(CURSOR_KEY, [...cursor, ...fresh.map((site) => site.id)].slice(-CURSOR_DEPTH));
      await store.put(LAST_CREATED_KEY, newestCreatedAt({ sites: fresh, previous: lastCreated }));
    }
    return fresh;
  },
});
