import { MarkdownVariant, PiecePropValueSchema, Property, Store } from '@activepieces/pieces-framework';
import { ClockodoClient } from './client';
import { clockodoAuth } from '../auth';
import { isNil } from '@activepieces/pieces-framework';
import { clockodoRequests } from './requests';

type ClockodoAuthValue = PiecePropValueSchema<typeof clockodoAuth>;

export function makeClient(auth: ClockodoAuthValue): ClockodoClient {
  return new ClockodoClient({
    email: auth.email,
    token: auth.token,
    clientName: auth.company_name,
    clientEmail: auth.company_email,
  });
}

async function loadOptions({
  auth,
  label,
  load,
}: {
  auth: { props: ClockodoAuthValue } | undefined;
  label: string;
  load: (client: ClockodoClient) => Promise<{ label: string; value: number }[]>;
}): Promise<DropdownState> {
  if (isNil(auth)) {
    return {
      disabled: true,
      placeholder: 'Connect Clockodo first',
      options: [],
    };
  }
  try {
    const options = await load(makeClient(auth.props));
    return { disabled: false, options };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      disabled: true,
      placeholder: `Could not load ${label}: ${reason}`,
      options: [],
    };
  }
}

export const clockodoCommon = {
  absenceType: (required = true) =>
    Property.StaticDropdown<number, boolean>({
      displayName: 'Type',
      required,
      options: {
        options: ABSENCE_TYPE_OPTIONS.map((o) => ({ value: Number(o.value), label: o.label })),
      },
    }),
  customer_id: (required = true, active: boolean | null = true) =>
    Property.Dropdown<number, boolean, typeof clockodoAuth>({
      auth: clockodoAuth,
      displayName: 'Customer',
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth,
          label: 'customers',
          load: async (client) => {
            const customers = await client.listAllCustomers({
              active: active === null ? undefined : active,
            });
            return customers.map((c) => ({ label: c.name, value: c.id }));
          },
        }),
    }),
  project_id: (
    required = true,
    requiresCustomer = true,
    active: boolean | null = true
  ) =>
    Property.Dropdown<number, boolean, typeof clockodoAuth>({
      auth: clockodoAuth,
      description: requiresCustomer ? 'Lists the projects of the selected customer.' : undefined,
      displayName: 'Project',
      required,
      refreshers: requiresCustomer ? ['customer_id'] : [],
      options: async ({ auth, customer_id }) => {
        if (requiresCustomer && !isNil(auth) && isNil(customer_id)) {
          return {
            disabled: true,
            placeholder: 'Select a customer first',
            options: [],
          };
        }
        return loadOptions({
          auth,
          label: 'projects',
          load: async (client) => {
            const projects = await client.listAllProjects({
              active: active === null ? undefined : active,
              customers_id: requiresCustomer
                ? clockodoRequests.parseId({ value: customer_id, field: 'Customer' })
                : undefined,
            });
            return projects.map((p) => ({ label: p.name, value: p.id }));
          },
        });
      },
    }),
  user_id: (required = true, active: boolean | null = true) =>
    Property.Dropdown<number, boolean, typeof clockodoAuth>({
      auth: clockodoAuth,
      displayName: 'User',
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth,
          label: 'users',
          load: async (client) => {
            const users = await client.listUsers();
            return users
              .filter((u) => active === null || u.active === active)
              .map((u) => ({ label: u.name, value: u.id }));
          },
        }),
    }),
  team_id: (required = true) =>
    Property.Dropdown<number, boolean, typeof clockodoAuth>({
      auth: clockodoAuth,
      displayName: 'Team',
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth,
          label: 'teams',
          load: async (client) => {
            const teams = await client.listTeams();
            return teams.map((t) => ({ label: t.name, value: t.id }));
          },
        }),
    }),
  service_id: (required = true, active: boolean | null = true) =>
    Property.Dropdown<number, boolean, typeof clockodoAuth>({
      auth: clockodoAuth,
      displayName: 'Service',
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth,
          label: 'services',
          load: async (client) => {
            const services = await client.listServices();
            return services
              .filter((s) => active === null || s.active === active)
              .map((s) => ({ label: s.name, value: s.id }));
          },
        }),
    }),
  legacyCheckbox: ({ displayName, statusName }: { displayName: string; statusName: string }) =>
    Property.Checkbox({
      displayName,
      description: `Sets Yes when ${statusName} is Keep or empty.`,
      required: false,
      advanced: true,
    }),
  updateInfo: () =>
    Property.MarkDown({
      value: 'Empty fields keep their current value, unless a checkbox under Advanced is ticked.',
      variant: MarkdownVariant.INFO,
    }),
  keepYesNo: ({ displayName, description, width }: { displayName: string; description?: string; width?: 'half' }) =>
    Property.StaticDropdown<string, false>({
      displayName,
      description,
      width,
      required: false,
      options: {
        options: [
          { label: 'Keep', value: 'keep' },
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    }),
  language: (required = true) =>
    Property.StaticDropdown({
      displayName: 'Language',
      description: 'Language of the Clockodo interface for this user.',
      required,
      options: {
        options: [
          { label: 'German', value: 'de' },
          { label: 'English', value: 'en' },
          { label: 'French', value: 'fr' },
        ],
      },
    }),
  color: (required = true) =>
    Property.StaticDropdown<number, boolean>({
      displayName: 'Color',
      description: 'Color of the customer in Clockodo.',
      required,
      options: {
        options: COLOR_OPTIONS.map((o) => ({ label: o.label, value: o.hex })),
      },
    }),
};

export function emptyToNull(val?: string | null): undefined | string | null {
  if (val === undefined || val === null) {
    return undefined;
  }
  return val || null;
}

export function currentYear(): number {
  return new Date().getUTCFullYear();
}

export function reformatDateTime(s?: string | null): string | undefined {
  if (!s) return undefined;
  return clockodoRequests.toClockodoDateTime({ value: s, field: 'Date/time' });
}

export function reformatDate(s?: string | null): string | undefined {
  if (!s) return undefined;
  return s.split('T', 2)[0];
}

export function normalizeColor(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  const numeric = /^\d+$/.test(text) ? Number(text) : undefined;
  const match = COLOR_OPTIONS.find((o) => numeric !== undefined && (o.index === numeric || o.hex === numeric));
  if (!match) {
    throw new Error(`Color must be one of the listed colors (Clockodo index 1-9), got ${String(value)}.`);
  }
  return match.index;
}

export function deletedResult(id: number): { success: true; id: number } {
  return { success: true, id };
}

const LEGACY_POLLING_KEY = 'lastItem';

export async function keepStoredCheckpoint({
  store,
  storeKey,
  isRepublish,
  adoptLegacy,
}: {
  store: Store;
  storeKey: string;
  isRepublish: boolean | undefined;
  adoptLegacy: boolean;
}): Promise<boolean> {
  const stored = await store.get<number>(storeKey);
  if (!isNil(stored)) {
    return isRepublish === true;
  }
  const legacy = await store.get<unknown>(LEGACY_POLLING_KEY);
  if (isNil(legacy)) {
    return false;
  }
  if (!adoptLegacy || isRepublish !== true || typeof legacy !== 'number' || !Number.isSafeInteger(legacy)) {
    await store.delete(LEGACY_POLLING_KEY);
    return false;
  }
  await store.put(storeKey, legacy);
  await store.delete(LEGACY_POLLING_KEY);
  return true;
}

export async function pollNewById<T extends { id: number }>({
  store,
  storeKey,
  items,
}: {
  store: Store;
  storeKey: string;
  items: T[];
}): Promise<T[]> {
  const checkpoint = await store.get<number>(storeKey);
  const maxId = items.reduce((max, item) => Math.max(max, item.id), checkpoint ?? 0);
  if (checkpoint === null || checkpoint === undefined) {
    await store.put(storeKey, maxId);
    return [];
  }
  const unique = new Map<number, T>();
  for (const item of items) {
    if (item.id > checkpoint && !unique.has(item.id)) {
      unique.set(item.id, item);
    }
  }
  const fresh = [...unique.values()].sort((a, b) => a.id - b.id);
  if (maxId > checkpoint) {
    await store.put(storeKey, maxId);
  }
  return fresh;
}

export function newestFirst<T extends { id: number }>({ items, limit }: { items: T[]; limit: number }): T[] {
  return [...items].sort((a, b) => b.id - a.id).slice(0, limit);
}

type DropdownState = {
  disabled: boolean;
  placeholder?: string;
  options: { label: string; value: number }[];
};

export const ABSENCE_TYPE_OPTIONS = [
  { value: '1', label: 'Regular holiday' },
  { value: '2', label: 'Special leaves' },
  { value: '3', label: 'Reduction of overtime' },
  { value: '4', label: 'Sick day' },
  { value: '5', label: 'Sick day of a child' },
  { value: '6', label: 'School / further education' },
  { value: '7', label: 'Maternity protection' },
  { value: '8', label: 'Home office (planned hours apply)' },
  { value: '9', label: 'Work out of office (planned hours apply)' },
  { value: '10', label: 'Special leaves (unpaid)' },
  { value: '11', label: 'Sick day (unpaid)' },
  { value: '12', label: 'Sick day of child (unpaid)' },
  { value: '13', label: 'Quarantine' },
  { value: '14', label: 'Military / civil service (full days)' },
  { value: '15', label: 'Sick day (sickness benefit)' },
];

export const COLOR_OPTIONS = [
  { index: 1, name: 'orange', label: 'Orange', hex: 0xee9163 },
  { index: 2, name: 'yellow', label: 'Yellow', hex: 0xf0d758 },
  { index: 3, name: 'green', label: 'Green', hex: 0x9de34a },
  { index: 4, name: 'turquoise', label: 'Turquoise', hex: 0x39e6ca },
  { index: 5, name: 'light_blue', label: 'Light Blue', hex: 0x56c6f9 },
  { index: 6, name: 'blue', label: 'Blue', hex: 0x3657f7 },
  { index: 7, name: 'purple', label: 'Purple', hex: 0x7b4be7 },
  { index: 8, name: 'magenta', label: 'Magenta', hex: 0xd065e6 },
  { index: 9, name: 'pink', label: 'Pink', hex: 0xfc71d1 },
];
