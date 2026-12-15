import { createHash } from 'node:crypto';
import { createTrigger, Store, TriggerStrategy } from '@activepieces/pieces-framework';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomEvent } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

const SEEN_KEY = 'fathom_new_event_name_seen';
const DISABLED_KEY = 'fathom_new_event_name_disabled';
const CHUNK_SIZE = 20000;
const MAX_REMEMBERED = 150000;

async function fetchEvents({ token, siteId }: { token: string; siteId: unknown }): Promise<FathomEvent[]> {
  return fathomClient.listAll<FathomEvent>({
    token,
    path: ['sites', fathomInput.requireText({ value: siteId, label: 'Site ID' }), 'events'],
    operation: 'list events',
    cursorOf: (event) => event.name,
  });
}

function seenKeyFor(siteId: unknown): string {
  return `${SEEN_KEY}_${String(siteId ?? '').trim()}`;
}

function fingerprint(name: string): string {
  return createHash('sha256').update(name).digest('hex').slice(0, 16);
}

async function readSeen({ store, key }: { store: Store; key: string }): Promise<string[] | null> {
  const count = await store.get<number>(`${key}_n`);
  if (typeof count !== 'number') {
    return null;
  }
  const chunks = await Promise.all(Array.from({ length: count }, (_, index) => store.get<string[]>(`${key}_${index}`)));
  return chunks.flatMap((chunk) => (Array.isArray(chunk) ? chunk : []));
}

async function writeSeen({ store, key, fingerprints }: { store: Store; key: string; fingerprints: string[] }): Promise<void> {
  const previous = await store.get<number>(`${key}_n`);
  const chunks = Array.from({ length: Math.ceil(fingerprints.length / CHUNK_SIZE) }, (_, index) =>
    fingerprints.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE),
  );
  await Promise.all(chunks.map((chunk, index) => store.put(`${key}_${index}`, chunk)));
  await store.put(`${key}_n`, chunks.length);
  const stale = typeof previous === 'number' ? previous : 0;
  await Promise.all(Array.from({ length: Math.max(0, stale - chunks.length) }, (_, offset) => store.delete(`${key}_${chunks.length + offset}`)));
}

function remember({ current, previous }: { current: string[]; previous: string[] }): string[] {
  const currentSet = new Set(current);
  const kept = previous.filter((value) => !currentSet.has(value));
  return [...current, ...kept.slice(-Math.max(0, MAX_REMEMBERED - current.length))];
}

export const newEventName = createTrigger({
  auth: fathomAuth,
  name: 'new_event_name',
  displayName: 'New Event Name',
  description:
    'Triggers when a custom event name is seen on a site for the first time. Each check lists all event names of the site (up to 100,000), and every API request counts toward your Fathom usage. Test shows the most recently created names; names Fathom returns without a creation time come last.',
  classification: 'READ',
  aiMetadata: {
    description: 'Fires once for each custom event name that first appears on the chosen Fathom Analytics site after the trigger is turned on. The payload is the event object (name, currency, created_at).',
  },
  outputSchema: fathomSchemas.event,
  type: TriggerStrategy.POLLING,
  props: {
    site_id: fathomProps.site(),
  },
  sampleData: {
    object: 'event',
    name: 'Signup',
    currency: null,
    created_at: '2026-11-30 10:00:00',
  },
  async onEnable({ auth, store, propsValue, isRepublish }) {
    const key = seenKeyFor(propsValue.site_id);
    const seen = await readSeen({ store, key });
    const wasDisabled = (await store.get<boolean>(DISABLED_KEY)) === true;
    await store.delete(DISABLED_KEY);
    if (isRepublish && !wasDisabled && seen !== null) {
      return;
    }
    const events = await fetchEvents({ token: auth.secret_text, siteId: propsValue.site_id });
    await writeSeen({ store, key, fingerprints: events.map((event) => fingerprint(event.name)) });
  },
  async onDisable({ store, isRepublish }) {
    if (!isRepublish) {
      await store.put(DISABLED_KEY, true);
    }
  },
  async test({ auth, propsValue }) {
    const events = await fetchEvents({ token: auth.secret_text, siteId: propsValue.site_id });
    return [...events].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))).slice(0, 5);
  },
  async run({ auth, store, propsValue }) {
    const key = seenKeyFor(propsValue.site_id);
    const events = await fetchEvents({ token: auth.secret_text, siteId: propsValue.site_id });
    const current = events.map((event) => fingerprint(event.name));
    const seen = await readSeen({ store, key });
    if (seen === null) {
      await writeSeen({ store, key, fingerprints: current });
      return [];
    }
    const seenNames = new Set(seen);
    const fresh = events.filter((event) => !seenNames.has(fingerprint(event.name)));
    await writeSeen({ store, key, fingerprints: remember({ current, previous: seen }) });
    return fresh;
  },
});
