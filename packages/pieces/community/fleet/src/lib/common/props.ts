import { HttpMethod } from '@activepieces/pieces-common';
import { DropdownState, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FLEET_ACTIVITY_TYPE_OPTIONS } from './activity-types';
import { FleetApiError, FleetCredentials, fleetClient } from './client';
import { fleetPolicyApi } from './policies';

export const fleetProps = {
  activityTypes,
  otherActivityTypes,
  host,
  actorFilter,
  hostFilter,
  detailsFilter,
  yesNo,
  limit,
  fleetId,
  policy,
  clampLimit,
  readOptionalInteger,
  readYes,
  fleetDropdownState,
  hostDropdownState,
  policyDropdownState,
  listPolicyOptions,
};

function activityTypes() {
  return Property.StaticMultiSelectDropdown({
    displayName: 'Activity Types',
    description: 'Only these activity types are included. Leave empty for all types.',
    required: false,
    options: { options: FLEET_ACTIVITY_TYPE_OPTIONS },
  });
}

function otherActivityTypes() {
  return Property.ShortText({
    displayName: 'Other Activity Types',
    description: 'Comma-separated type names missing from the list.',
    placeholder: 'ran_script, locked_host',
    required: false,
    advanced: true,
  });
}

function host({ description = HOST_DESCRIPTION }: { description?: string } = {}) {
  return Property.Dropdown<string, true, typeof fleetAuth>({
    auth: fleetAuth,
    displayName: 'Host',
    description,
    required: true,
    refreshers: [],
    refreshOnSearch: true,
    options: async ({ auth }, { searchValue }) => {
      if (auth === undefined) {
        return { disabled: true, options: [], placeholder: 'Connect your Fleet account first' };
      }
      return hostDropdownState({ auth: auth.props, search: searchValue });
    },
  });
}

function actorFilter() {
  return Property.ShortText({
    displayName: 'Actor',
    description: 'Only activities by this user. Enter their email or full name.',
    placeholder: 'jane@example.com',
    required: false,
    advanced: true,
  });
}

function hostFilter() {
  return Property.Dropdown<string, false, typeof fleetAuth>({
    auth: fleetAuth,
    displayName: 'Host',
    description: 'Only activities about this host. Pick one, or map a hostname or a host ID. Most activities name the host only by ID and display name.',
    required: false,
    advanced: true,
    refreshers: [],
    refreshOnSearch: true,
    options: async ({ auth }, { searchValue }) => {
      if (auth === undefined) {
        return { disabled: true, options: [], placeholder: 'Connect your Fleet account first' };
      }
      return hostDropdownState({ auth: auth.props, search: searchValue });
    },
  });
}

function detailsFilter() {
  return Property.Object({
    displayName: 'Detail Matches',
    description: 'Only activities whose details have all of these key and value pairs, for example policy_id = 12. Not case-sensitive.',
    required: false,
    advanced: true,
  });
}

function yesNo({ displayName, description, defaultValue, advanced = false }: { displayName: string; description: string; defaultValue: 'yes' | 'no'; advanced?: boolean }) {
  return Property.StaticDropdown<string>({
    displayName,
    description,
    required: false,
    defaultValue,
    ...(advanced ? { advanced: true } : {}),
    options: {
      options: [
        { label: 'Yes', value: 'yes' },
        { label: 'No', value: 'no' },
      ],
    },
  });
}

function limit({ defaultValue, max }: { defaultValue: number; max: number }) {
  return Property.Number({
    displayName: 'Limit',
    description: `Maximum number of results to return (1-${max}).`,
    required: false,
    defaultValue,
    advanced: true,
  });
}

function fleetId({ includeNoFleet = true, description = FLEET_DESCRIPTION }: { includeNoFleet?: boolean; description?: string } = {}) {
  return Property.Dropdown<number, false, typeof fleetAuth>({
    auth: fleetAuth,
    displayName: 'Fleet',
    description,
    required: false,
    advanced: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (auth === undefined) {
        return { disabled: true, options: [], placeholder: 'Connect your Fleet account first' };
      }
      return fleetDropdownState({ auth: auth.props, includeNoFleet });
    },
  });
}

function policy({ description }: { description: string }) {
  return Property.Dropdown<number, true, typeof fleetAuth>({
    auth: fleetAuth,
    displayName: 'Policy',
    description,
    required: true,
    refreshers: [],
    refreshOnSearch: true,
    options: async ({ auth }, { searchValue }) => {
      if (auth === undefined) {
        return { disabled: true, options: [], placeholder: 'Connect your Fleet account first' };
      }
      return policyDropdownState({ auth: auth.props, search: searchValue });
    },
  });
}

async function fleetDropdownState({ auth, includeNoFleet }: { auth: FleetCredentials; includeNoFleet: boolean }): Promise<DropdownState<number>> {
  try {
    const { fleets, truncated } = await listFleetOptions({ auth });
    const placeholder = fleets.length === 0 ? 'No fleets in Fleet' : truncated ? `Showing the first ${fleets.length} fleets. Map a fleet ID for others.` : undefined;
    return {
      disabled: false,
      options: includeNoFleet ? [NO_FLEET_OPTION, ...fleets] : fleets,
      ...(placeholder === undefined ? {} : { placeholder }),
    };
  } catch (error) {
    return { disabled: true, options: [], placeholder: fleetErrorPlaceholder(error) };
  }
}

function fleetErrorPlaceholder(error: unknown): string {
  if (error instanceof FleetApiError && error.status === 402) {
    return 'Fleets need Fleet Premium. Leave empty.';
  }
  if (error instanceof FleetApiError && error.status === 403) {
    return 'This API user cannot list fleets.';
  }
  return `Could not load fleets: ${error instanceof Error ? error.message : String(error)}`;
}

async function hostDropdownState({ auth, search }: { auth: FleetCredentials; search: string | undefined }): Promise<DropdownState<string>> {
  try {
    const options = await listHostOptions({ auth, search });
    const placeholder =
      options.length === 0
        ? 'No hosts match. Map a serial number, UUID, hostname or id:<n> instead.'
        : options.length >= HOST_OPTION_LIMIT
          ? `Showing the first ${HOST_OPTION_LIMIT} hosts. Type to search; a host picked by search stays saved even if it is not listed here.`
          : undefined;
    return { disabled: false, options, ...(placeholder === undefined ? {} : { placeholder }) };
  } catch (error) {
    return { disabled: true, options: [], placeholder: `Could not load hosts: ${error instanceof Error ? error.message : String(error)}` };
  }
}

async function policyDropdownState({ auth, search }: { auth: FleetCredentials; search: string | undefined }): Promise<DropdownState<number>> {
  try {
    const { options, truncated } = await listPolicyOptions({ auth });
    const text = search?.trim().toLowerCase() ?? '';
    const matching = text.length === 0 ? options : options.filter((option) => option.label.toLowerCase().includes(text) || String(option.value) === text);
    const placeholder =
      matching.length === 0
        ? text.length === 0
          ? 'No policies found in Fleet'
          : 'No policies match. Map a policy ID from List Policies instead.'
        : truncated
          ? `Showing the first ${options.length} policies. Map a policy ID from List Policies for others.`
          : undefined;
    return { disabled: false, options: matching, ...(placeholder === undefined ? {} : { placeholder }) };
  } catch (error) {
    return { disabled: true, options: [], placeholder: `Could not load policies: ${error instanceof Error ? error.message : String(error)}` };
  }
}

async function listPolicyOptions({ auth }: { auth: FleetCredentials }): Promise<{ options: { label: string; value: number }[]; truncated: boolean }> {
  const global = await fleetPolicyApi.listPolicies({ auth, fleetId: undefined, platform: undefined });
  let options = toPolicyOptions({ policies: global.policies, fleetName: undefined });
  let truncated = global.has_more;
  const fleets = await listFleetsForPolicies({ auth });
  truncated = truncated || fleets.truncated;
  for (const [index, fleet] of fleets.fleets.entries()) {
    if (options.length >= MAX_POLICY_OPTIONS || index >= MAX_POLICY_FLEETS) {
      truncated = true;
      break;
    }
    const listed = await fleetPolicyApi.listPolicies({ auth, fleetId: fleet.value, platform: undefined });
    const fleetOptions = toPolicyOptions({ policies: listed.policies, fleetName: fleet.label }).filter((option) => !options.some((known) => known.value === option.value));
    options = [...options, ...fleetOptions];
    truncated = truncated || listed.has_more;
  }
  if (options.length > MAX_POLICY_OPTIONS) {
    return { options: options.slice(0, MAX_POLICY_OPTIONS), truncated: true };
  }
  return { options, truncated };
}

async function listFleetsForPolicies({ auth }: { auth: FleetCredentials }): Promise<{ fleets: { label: string; value: number }[]; truncated: boolean }> {
  try {
    return await listFleetOptions({ auth });
  } catch (error) {
    if (error instanceof FleetApiError && FLEETS_UNAVAILABLE_STATUSES.includes(error.status)) {
      return { fleets: [], truncated: false };
    }
    throw error;
  }
}

function toPolicyOptions({ policies, fleetName }: { policies: { id: number | null; name: string | null }[]; fleetName: string | undefined }): { label: string; value: number }[] {
  return policies.flatMap((item) => {
    if (item.id === null) {
      return [];
    }
    const name = item.name ?? `Policy ${item.id}`;
    return [{ label: fleetName === undefined ? name : `${fleetName} / ${name}`, value: item.id }];
  });
}

async function listFleetOptions({ auth }: { auth: FleetCredentials }): Promise<{ fleets: { label: string; value: number }[]; truncated: boolean }> {
  const majorVersion = await fleetClient.getMajorVersion(auth);
  const get = ({ path, key }: { path: string; key: string }) => async () => {
    const read = async ({ page, perPage }: { page: number; perPage: number }) => {
      const response = await fleetClient.request<unknown>({ auth, method: HttpMethod.GET, path, queryParams: { page, per_page: perPage } });
      const body = response.body;
      return fleetClient.isRecord(body) && Array.isArray(body[key]) ? body[key].filter(fleetClient.isRecord) : [];
    };
    const items = await read({ page: 0, perPage: FLEET_PAGE_SIZE });
    const truncated = items.length >= FLEET_PAGE_SIZE && (await read({ page: FLEET_PAGE_SIZE, perPage: 1 })).length > 0;
    return { items, truncated };
  };
  const { items, truncated } = await fleetClient.withVersionFallback({
    majorVersion,
    v5: get({ path: '/fleets', key: 'fleets' }),
    v4: get({ path: '/teams', key: 'teams' }),
  });
  const fleets = items.flatMap((item) => {
    const id = fleetClient.readNumber(item['id']);
    return id === null ? [] : [{ label: fleetClient.readString(item['name']) ?? `Fleet ${id}`, value: id }];
  });
  return { fleets, truncated };
}

async function listHostOptions({ auth, search }: { auth: FleetCredentials; search: string | undefined }): Promise<{ label: string; value: string }[]> {
  const query = search?.trim();
  const response = await fleetClient.request<unknown>({
    auth,
    method: HttpMethod.GET,
    path: '/hosts',
    queryParams: { query: query === undefined || query.length === 0 ? undefined : query, page: 0, per_page: HOST_OPTION_LIMIT, order_key: 'display_name', order_direction: 'asc' },
  });
  const body = response.body;
  const hosts = fleetClient.isRecord(body) && Array.isArray(body['hosts']) ? body['hosts'].filter(fleetClient.isRecord) : [];
  return hosts.flatMap((item) => {
    const id = fleetClient.readNumber(item['id']);
    if (id === null) {
      return [];
    }
    const name = fleetClient.readString(item['display_name']) ?? fleetClient.readString(item['hostname']) ?? `Host ${id}`;
    const serial = fleetClient.readString(item['hardware_serial']);
    return [{ label: serial === null || serial.length === 0 ? name : `${name} (${serial})`, value: `id:${id}` }];
  });
}

function clampLimit({ value, defaultValue, max }: { value: unknown; defaultValue: number; max: number }): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim().length > 0 ? Number(value) : NaN;
  if (!Number.isFinite(parsed)) {
    return defaultValue;
  }
  if (parsed < 1 || parsed > max) {
    throw new Error(`Limit must be between 1 and ${max}.`);
  }
  return Math.trunc(parsed);
}

function readYes(value: unknown): boolean {
  if (value === true || value === 1) {
    return true;
  }
  return typeof value === 'string' && YES_VALUES.includes(value.trim().toLowerCase());
}

function readOptionalInteger({ value, name }: { value: unknown; name: string }): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a whole number of 0 or more.`);
  }
  return parsed;
}

const HOST_DESCRIPTION = 'Pick a host, or map a serial, UUID, hostname or id:<n> (a host ID from List or Search Hosts).';
const FLEET_DESCRIPTION = 'Fleet Premium only (called a team on Fleet 4). Leave empty for all hosts.';
const NO_FLEET_OPTION = { label: 'No fleet', value: 0 };
const FLEETS_UNAVAILABLE_STATUSES = [402, 403, 404];
const YES_VALUES = ['yes', 'true', '1'];
const MAX_POLICY_OPTIONS = 1000;
const MAX_POLICY_FLEETS = 50;
const FLEET_PAGE_SIZE = 500;
const HOST_OPTION_LIMIT = 50;
