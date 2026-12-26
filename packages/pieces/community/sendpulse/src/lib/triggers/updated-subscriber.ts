import {
  createTrigger,
  isNil,
  MarkdownVariant,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { sendpulseAuth } from '../common/auth';
import { sendpulseApiCall, SendPulseAuthProps } from '../common/client';
import { mailingListDropdown } from '../common/props';
import { HttpMethod } from '@activepieces/pieces-common';

export const updatedSubscriberTrigger = createTrigger({
  auth: sendpulseAuth,
  name: 'updated_subscriber',
  classification: 'READ',
  displayName: 'Updated Subscriber',
  description: 'Fires when a subscriber\'s details change in the mailing list.',
  aiMetadata: {
    description: 'Polls the selected SendPulse mailing list (address book) and fires when an existing subscriber\'s details or variables change between checks. Each event represents one changed contact and includes the previous data, current data, and a diff of the changed fields.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    mailingListId: mailingListDropdown,
    info: Property.MarkDown({
      value:
        'Checks the list on a schedule. The first check only records subscribers; later checks fire on changes.',
      variant: MarkdownVariant.INFO,
    }),
  },

  async onEnable(context) {
    if (context.isRepublish && !isNil(await context.store.get('last_check'))) {
      return;
    }
    await context.store.put('mailing_list_id', String(context.propsValue.mailingListId));
    await context.store.put('last_check', Date.now().toString());
  },

  async onDisable(context) {
    if (context.isRepublish) {
      return;
    }
    await context.store.delete('mailing_list_id');
    await context.store.delete('last_check');
    await context.store.delete('subscribers_cache');
  },

  async run(context) {
    const mailingListId = await context.store.get('mailing_list_id');
    
    if (!mailingListId) {
      return [];
    }

    try {
      const currentSubscribers = await fetchSubscribers({
        auth: context.auth.props,
        mailingListId: String(mailingListId),
      });

      const cachedSubscribers = await context.store.get('subscribers_cache');

      if (!cachedSubscribers) {
        await context.store.put('subscribers_cache', JSON.stringify(currentSubscribers));
        return [];
      }

      const previousByEmail = new Map(
        parseSnapshot({ raw: cachedSubscribers }).map((subscriber) => [subscriber.email, subscriber])
      );
      const changes = [];

      for (const current of currentSubscribers) {
        const previous = previousByEmail.get(current.email);

        if (previous && JSON.stringify(current) !== JSON.stringify(previous)) {
          changes.push({
            id: `${current.email}_${Date.now()}`,
            email: current.email,
            mailingListId,
            previousData: previous,
            currentData: current,
            updatedAt: new Date().toISOString(),
            changes: detectChanges({ previous, current }),
          });
        }
      }

      await context.store.put('subscribers_cache', JSON.stringify(currentSubscribers));
      await context.store.put('last_check', Date.now().toString());

      return changes;
    } catch (error) {
      console.error('Error checking for subscriber updates:', error);
      return [];
    }
  },

  async test() {
    return [
      {
        id: 'test-updated@example.com_1234567890',
        email: 'test-updated@example.com',
        mailingListId: '123456',
        previousData: {
          email: 'test-updated@example.com',
          variables: { name: 'Old Name' },
        },
        currentData: {
          email: 'test-updated@example.com',
          variables: { name: 'New Name' },
        },
        updatedAt: new Date().toISOString(),
        changes: {
          'variables.name': {
            from: 'Old Name',
            to: 'New Name',
          },
        },
      },
    ];
  },

  sampleData: {
    id: 'updated-user@example.com_1234567890',
    email: 'updated-user@example.com',
    mailingListId: '123456',
    previousData: {
      email: 'updated-user@example.com',
      variables: { phone: '+1234567890', name: 'John' },
    },
    currentData: {
      email: 'updated-user@example.com',
      variables: { phone: '+0987654321', name: 'John Updated' },
    },
    updatedAt: '2023-06-01T12:30:00.000Z',
    changes: {
      'variables.phone': {
        from: '+1234567890',
        to: '+0987654321',
      },
      'variables.name': {
        from: 'John',
        to: 'John Updated',
      },
    },
  },
});

async function fetchSubscribers({
  auth,
  mailingListId,
}: {
  auth: SendPulseAuthProps;
  mailingListId: string;
}): Promise<SubscriberRecord[]> {
  let subscribers: SubscriberRecord[] = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await sendpulseApiCall<unknown>({
      method: HttpMethod.GET,
      auth,
      resourceUri: `/addressbooks/${mailingListId}/emails`,
      query: { limit: PAGE_SIZE, offset: page * PAGE_SIZE },
    });
    const items: unknown[] = Array.isArray(response) ? response : [];
    const candidate = [...subscribers, ...items.filter(isSubscriberRecord)];

    if (storedSize({ subscribers: candidate }) > SNAPSHOT_BYTE_BUDGET) {
      break;
    }
    subscribers = candidate;

    if (items.length < PAGE_SIZE) {
      break;
    }
  }

  return subscribers;
}

function storedSize({ subscribers }: { subscribers: SubscriberRecord[] }): number {
  return Buffer.byteLength(JSON.stringify(JSON.stringify(subscribers)));
}

function parseSnapshot({ raw }: { raw: unknown }): SubscriberRecord[] {
  const parsed: unknown = JSON.parse(String(raw));
  return Array.isArray(parsed) ? parsed.filter(isSubscriberRecord) : [];
}

function isSubscriberRecord(value: unknown): value is SubscriberRecord {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'email') === 'string';
}

function detectChanges({
  previous,
  current,
}: {
  previous: Record<string, unknown>;
  current: Record<string, unknown>;
}): Record<string, { from: unknown; to: unknown }> {
  const allKeys = new Set([...Object.keys(previous), ...Object.keys(current)]);

  return Object.fromEntries(
    [...allKeys]
      .filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(current[key]))
      .map((key) => [key, { from: previous[key], to: current[key] }])
  );
}

const PAGE_SIZE = 100;
const MAX_PAGES = 100;
const SNAPSHOT_BYTE_BUDGET = 450_000;

type SubscriberRecord = { email: string } & Record<string, unknown>;
