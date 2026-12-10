import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { fathomAuth } from '../auth';
import { fathomClient, FathomSite } from '../common/client';
import { fathomSchemas } from '../common/schemas';

const SEEN_KEY = 'fathom_new_site_seen_ids';
const DISABLED_KEY = 'fathom_new_site_disabled';

async function fetchSites(token: string): Promise<FathomSite[]> {
  return fathomClient.listAll<FathomSite>({
    token,
    path: ['sites'],
    operation: 'list sites',
    cursorOf: (site) => site.id,
  });
}

export const newSite = createTrigger({
  auth: fathomAuth,
  name: 'new_site',
  displayName: 'New Site',
  description:
    'Triggers when a new site is added to the Fathom account. Each check lists all sites (up to 10,000; above that the check fails), and every API request counts toward your Fathom usage.',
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
    const seen = await store.get<string[]>(SEEN_KEY);
    const wasDisabled = (await store.get<boolean>(DISABLED_KEY)) === true;
    await store.delete(DISABLED_KEY);
    if (isRepublish && !wasDisabled && Array.isArray(seen)) {
      return;
    }
    const sites = await fetchSites(auth.secret_text);
    await store.put(SEEN_KEY, sites.map((site) => site.id));
  },
  async onDisable({ store, isRepublish }) {
    if (!isRepublish) {
      await store.put(DISABLED_KEY, true);
    }
  },
  async test({ auth }) {
    const sites = await fetchSites(auth.secret_text);
    return sites.slice(-5).reverse();
  },
  async run({ auth, store }) {
    const sites = await fetchSites(auth.secret_text);
    const seen = await store.get<string[]>(SEEN_KEY);
    if (!Array.isArray(seen)) {
      await store.put(SEEN_KEY, sites.map((site) => site.id));
      return [];
    }
    const seenIds = new Set(seen);
    const fresh = sites.filter((site) => !seenIds.has(site.id));
    await store.put(SEEN_KEY, sites.map((site) => site.id));
    return fresh;
  },
});
