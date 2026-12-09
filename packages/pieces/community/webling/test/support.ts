import {
  AppConnectionType,
  AppConnectionValueForAuthProperty,
  Store,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import {
  createMockActionContext,
  createMockPollingTriggerContext,
} from '../../../framework/src/lib/test';
import { weblingAuth } from '../src/lib/auth';
import { onEventChanged } from '../src/lib/triggers/calendar-event';
import { onChangedData } from '../src/lib/triggers/on-changed-data';

export const auth: AppConnectionValueForAuthProperty<typeof weblingAuth> = {
  type: AppConnectionType.CUSTOM_AUTH,
  props: { baseUrl: 'club.webling.ch', apikey: 'key' },
};

export const eventTrigger = eventPolling();
export const dataTrigger = dataPolling();

export function memoryStore(): Store {
  const data = new Map<string, string>();
  return {
    put: async <T>(key: string, value: T) => {
      data.set(key, JSON.stringify(value));
      return value;
    },
    get: async <T>(key: string): Promise<T | null> => {
      const raw = data.get(key);
      return raw === undefined ? null : JSON.parse(raw);
    },
    delete: async (key: string) => {
      data.delete(key);
    },
  };
}

export function jsonResponse({ body }: { body: unknown }) {
  return { status: 200, headers: {}, body: JSON.parse(JSON.stringify(body)) };
}

export function eventContext({
  store,
  isRepublish,
  calendarId = '235',
}: {
  store: Store;
  isRepublish?: boolean;
  calendarId?: string;
}) {
  return {
    ...createMockPollingTriggerContext<typeof eventTrigger.props>({
      propsValue: { calendarId },
    }),
    auth,
    store,
    isRepublish,
    files: createMockActionContext({ propsValue: {} }).files,
  };
}

export function dataContext({
  store,
  isRepublish,
}: {
  store: Store;
  isRepublish?: boolean;
}) {
  return {
    ...createMockPollingTriggerContext<typeof dataTrigger.props>({
      propsValue: {},
    }),
    auth,
    store,
    isRepublish,
    files: createMockActionContext({ propsValue: {} }).files,
  };
}

export function idsOf({ items }: { items: unknown[] }): string[] {
  return items.map((item) =>
    typeof item === 'object' && item !== null && 'id' in item
      ? String(item.id)
      : ''
  );
}

function eventPolling() {
  if (onEventChanged.type !== TriggerStrategy.POLLING) {
    throw new Error('expected a polling trigger');
  }
  return onEventChanged;
}

function dataPolling() {
  if (onChangedData.type !== TriggerStrategy.POLLING) {
    throw new Error('expected a polling trigger');
  }
  return onChangedData;
}
