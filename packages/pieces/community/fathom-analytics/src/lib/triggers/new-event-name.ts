import { createHash } from 'node:crypto';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomEvent } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

const SEEN_KEY = 'fathom_new_event_name_seen';

async function fetchEvents({ token, siteId }: { token: string; siteId: unknown }): Promise<FathomEvent[]> {
  return fathomClient.listAll<FathomEvent>({
    token,
    path: ['sites', fathomInput.requireText({ value: siteId, label: 'Site ID' }), 'events'],
    operation: 'list events',
    cursorOf: (event) => event.name,
  });
}

function seenKeyFor(siteId: unknown): string {
  return `${SEEN_KEY}_${String(siteId)}`;
}

function fingerprint(name: string): string {
  return createHash('sha256').update(name).digest('hex').slice(0, 16);
}

export const newEventName = createTrigger({
  auth: fathomAuth,
  name: 'new_event_name',
  displayName: 'New Event Name',
  description:
    'Triggers when a custom event name is seen on a site for the first time. Each check lists all event names of the site (up to 10,000; above that the check fails), and every API request counts toward your Fathom usage. Fathom lists events by name, so Test shows the first names alphabetically, not the newest.',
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
    const seen = await store.get<string[]>(key);
    if (isRepublish && Array.isArray(seen)) {
      return;
    }
    const events = await fetchEvents({ token: auth.secret_text, siteId: propsValue.site_id });
    await store.put(key, events.map((event) => fingerprint(event.name)));
  },
  async onDisable() {
    return;
  },
  async test({ auth, propsValue }) {
    const events = await fetchEvents({ token: auth.secret_text, siteId: propsValue.site_id });
    return events.slice(0, 5);
  },
  async run({ auth, store, propsValue }) {
    const key = seenKeyFor(propsValue.site_id);
    const events = await fetchEvents({ token: auth.secret_text, siteId: propsValue.site_id });
    const seen = await store.get<string[]>(key);
    if (!Array.isArray(seen)) {
      await store.put(key, events.map((event) => fingerprint(event.name)));
      return [];
    }
    const seenNames = new Set(seen);
    const fresh = events.filter((event) => !seenNames.has(fingerprint(event.name)));
    await store.put(key, events.map((event) => fingerprint(event.name)));
    return fresh;
  },
});
