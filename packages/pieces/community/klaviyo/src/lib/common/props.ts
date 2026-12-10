import { AppConnectionType, Property } from '@activepieces/pieces-framework';
import { klaviyoAuth, KlaviyoAuthValue } from './auth';
import {
  equalsFilter,
  isRecord,
  KlaviyoCapError,
  KlaviyoPage,
  klaviyoApi,
  KlaviyoResource,
  pathFor,
  privateKeyMessage,
  textOf,
} from './client';

export async function listOptions({ auth, searchValue }: { auth: KlaviyoAuthValue | undefined; searchValue: string | undefined }): Promise<DropdownResult> {
  return groupOptions({ auth, searchValue, path: '/lists', what: 'lists' });
}

export async function segmentOptions({ auth, searchValue }: { auth: KlaviyoAuthValue | undefined; searchValue: string | undefined }): Promise<DropdownResult> {
  return groupOptions({ auth, searchValue, path: '/segments', what: 'segments' });
}

export async function metricOptions({ auth, searchValue }: { auth: KlaviyoAuthValue | undefined; searchValue?: string }): Promise<DropdownResult> {
  if (!auth) {
    return { disabled: true, placeholder: 'Connect your account', options: [] };
  }
  if (auth.type !== AppConnectionType.SECRET_TEXT) {
    return { disabled: true, placeholder: privateKeyMessage(['metrics:read']), options: [] };
  }
  const search = textOf(searchValue?.trim())?.toLowerCase();
  try {
    const options: { label: string; value: string }[] = [];
    let cursor: string | null = null;
    const deadlineAt = Date.now() + OPTIONS_TIME_BUDGET_MS;
    for (let scanned = 0; scanned < MAX_METRICS_SCANNED && Date.now() < deadlineAt; ) {
      const page: KlaviyoPage = await klaviyoApi.listPage({ auth, path: '/metrics', cursor, stopAt: deadlineAt + OPTIONS_STOP_GRACE_MS });
      scanned += page.items.length;
      for (const metric of page.items) {
        const option = metricOption(metric);
        if (search === undefined || option.label.toLowerCase().includes(search)) {
          options.push(option);
        }
      }
      if (options.length > MAX_DROPDOWN_ITEMS || (options.length === MAX_DROPDOWN_ITEMS && page.has_more)) {
        return { disabled: false, placeholder: `Showing the first ${MAX_DROPDOWN_ITEMS} metrics. Type part of a name to find others.`, options: options.slice(0, MAX_DROPDOWN_ITEMS) };
      }
      if (!page.has_more || page.items.length === 0) {
        return { disabled: false, options };
      }
      cursor = page.next_cursor;
    }
    return { disabled: false, placeholder: 'Searched part of your metrics. Type a more exact name if yours is missing.', options };
  } catch (error) {
    return errorState(error);
  }
}

export function normalizePhone(value: string): string {
  const stripped = value.trim().replace(/\(\s*0\s*\)/g, '').replace(/[\s\-().]/g, '').replace(/^00(?=\d)/, '+');
  return /^\d+$/.test(stripped) ? `+${stripped}` : stripped;
}

export function profileSearchFilter(searchValue: string): string {
  const text = searchValue.trim();
  if (text.includes('@')) {
    return equalsFilter({ field: 'email', value: text });
  }
  if (text.startsWith('+')) {
    return equalsFilter({ field: 'phone_number', value: normalizePhone(text) });
  }
  return equalsFilter({ field: 'id', value: text });
}

export const profileIdDropdown = Property.Dropdown({
  displayName: 'Profile Id',
  description: 'Shows the 100 newest profiles. Type an exact email, an E.164 phone number (starting with +) or a profile ID to find others.',
  required: true,
  auth: klaviyoAuth,
  refreshers: ['auth'],
  refreshOnSearch: true,
  options: async ({ auth }, { searchValue }) => profileOptions({ auth, searchValue }),
});

export const allProfileIdsMultiSelectDropdown = Property.MultiSelectDropdown({
  displayName: 'Profile Ids',
  description: 'Select one or more of the 100 newest Klaviyo profiles. For other profiles, map their profile IDs from an earlier step.',
  required: true,
  auth: klaviyoAuth,
  refreshers: ['auth'],
  options: async ({ auth }) => profileOptions({ auth, searchValue: undefined, multi: true }),
});

export const profileIdsMultiSelectDropdown = Property.MultiSelectDropdown({
  displayName: 'Profile Ids',
  description: 'Select one or more of the 100 members most recently added to the chosen list. For other members, map their profile IDs from an earlier step.',
  required: true,
  auth: klaviyoAuth,
  refreshers: ['auth', 'list_id'],
  options: async ({ auth, list_id }) => {
    if (!auth) {
      return { disabled: true, placeholder: 'Connect your account', options: [] };
    }
    const listId = textOf(list_id);
    if (listId === undefined) {
      return { disabled: true, placeholder: 'Select a list first', options: [] };
    }
    try {
      const page = await klaviyoApi.listPage({
        auth,
        path: `${pathFor(['lists', listId])}/profiles`,
        query: { 'page[size]': 100, sort: '-joined_group_at' },
      });
      return {
        disabled: false,
        placeholder: page.has_more ? 'Showing the 100 most recently added members. Map profile IDs for others.' : undefined,
        options: page.items.map(profileOption),
      };
    } catch (error) {
      return errorState(error);
    }
  },
});

export const listIdDropdown = Property.Dropdown({
  displayName: 'List Id',
  description: 'Select a list, or type its exact name to search.',
  required: true,
  auth: klaviyoAuth,
  refreshers: ['auth'],
  refreshOnSearch: true,
  options: async ({ auth }, { searchValue }) => listOptions({ auth, searchValue }),
});

export const countryCode = Property.ShortText({
  displayName: 'Country Code',
  description:
    'Enter 2-letter ISO country code. Popular: US, GB, CA, DE, FR, AU, JP, CN, IN, BR',
  required: false,
});

const MAX_DROPDOWN_ITEMS = 1000;
const MAX_GROUP_OPTIONS = 500;

const MAX_METRICS_SCANNED = 5000;
const OPTIONS_TIME_BUDGET_MS = 40_000;
const OPTIONS_STOP_GRACE_MS = 15_000;

async function profileOptions({ auth, searchValue, multi }: { auth: KlaviyoAuthValue | undefined; searchValue: string | undefined; multi?: boolean }): Promise<DropdownResult> {
  if (!auth) {
    return { disabled: true, placeholder: 'Connect your account', options: [] };
  }
  try {
    const search = textOf(searchValue?.trim());
    const page = await klaviyoApi.listPage({
      auth,
      path: '/profiles',
      query: search === undefined
        ? { 'page[size]': 100, sort: '-created' }
        : { 'page[size]': 100, filter: profileSearchFilter(search) },
    });
    return {
      disabled: false,
      placeholder: search !== undefined ? undefined : multi === true ? (page.has_more ? 'Showing the 100 newest profiles. Map profile IDs for others.' : undefined) : 'Type an exact email to find others',
      options: page.items.map(profileOption),
    };
  } catch (error) {
    return errorState(error);
  }
}

async function groupOptions({ auth, searchValue, path, what }: { auth: KlaviyoAuthValue | undefined; searchValue: string | undefined; path: string; what: string }): Promise<DropdownResult> {
  if (!auth) {
    return { disabled: true, placeholder: 'Connect your account', options: [] };
  }
  const search = textOf(searchValue?.trim());
  try {
    const { items } = await klaviyoApi.listAll({
      auth,
      path,
      query: search === undefined ? undefined : { filter: equalsFilter({ field: 'name', value: search }) },
      maxItems: MAX_GROUP_OPTIONS,
      what,
      deadlineAt: Date.now() + OPTIONS_TIME_BUDGET_MS,
      stopAt: Date.now() + OPTIONS_TIME_BUDGET_MS + OPTIONS_STOP_GRACE_MS,
    });
    return {
      disabled: false,
      options: items.map((item) => ({ label: textOf(item.attributes['name']) ?? item.id, value: item.id })),
    };
  } catch (error) {
    if (error instanceof KlaviyoCapError) {
      return {
        disabled: false,
        placeholder: `More than ${error.maxItems} ${what}: type the exact name to find one.`,
        options: [],
      };
    }
    return errorState(error);
  }
}

function profileOption(profile: KlaviyoResource): { label: string; value: string } {
  const name = [textOf(profile.attributes['first_name']), textOf(profile.attributes['last_name'])].filter((part) => part !== undefined).join(' ');
  const contact = textOf(profile.attributes['email']) ?? textOf(profile.attributes['phone_number']);
  const label = name !== '' && contact !== undefined ? `${name} (${contact})` : name !== '' ? name : contact ?? profile.id;
  return { label, value: profile.id };
}

function metricOption(metric: KlaviyoResource): { label: string; value: string } {
  const name = textOf(metric.attributes['name']) ?? metric.id;
  const integration = metric.attributes['integration'];
  const source = isRecord(integration) ? textOf(integration['name']) : undefined;
  return { label: source === undefined ? name : `${name} (${source})`, value: metric.id };
}

function errorState(error: unknown): DropdownResult {
  return {
    disabled: true,
    placeholder: error instanceof Error ? error.message.slice(0, 300) : 'Klaviyo request failed.',
    options: [],
  };
}

type DropdownResult = {
  disabled: boolean;
  placeholder?: string;
  options: { label: string; value: string }[];
};
