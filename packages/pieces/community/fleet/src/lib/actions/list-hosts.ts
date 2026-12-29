import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, OutputSchemaField, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';

export const listHostsAction = createAction({
  auth: fleetAuth,
  name: 'list_hosts',
  classification: 'SEARCH',
  displayName: 'List or Search Hosts',
  description: 'Lists hosts (devices) enrolled in Fleet, or searches them by hostname, serial number, UUID, IP address or end-user email.',
  audience: 'both',
  aiMetadata: {
    description:
      'List Fleet hosts, or search them: the search text matches hostname, serial number, UUID, IP address or end-user email (partial matches work). Optional filters: status and fleet (a fleet ID; 0 = hosts with no fleet). Returns each host\'s numeric id and core details; to act on a host, pass that id to Get Host, Run Script, Lock Host or Unlock Host as id:<n> (for example id:42). Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    status: Property.StaticDropdown<string>({
      displayName: 'Status',
      description: 'Only hosts with this status. Leave empty for all.',
      required: false,
      options: {
        options: [
          { label: 'Online', value: 'online' },
          { label: 'Offline', value: 'offline' },
          { label: 'Missing (offline 30+ days)', value: 'missing' },
          { label: 'New (enrolled in the last 24 hours)', value: 'new' },
        ],
      },
    }),
    query: Property.ShortText({
      displayName: 'Search',
      description: 'Matches hostname, serial number, UUID, IP address or end-user email. Leave empty to list all hosts.',
      placeholder: 'Hostname, serial, UUID, IP or email',
      required: false,
    }),
    fleet_id: fleetProps.fleetId(),
    limit: fleetProps.limit({ defaultValue: 50, max: 500 }),
  },
  outputSchema: {
    fields: [
      { key: 'hosts', label: 'Hosts', labelKey: 'display_name', listItems: hostFields() },
      { key: 'count', label: 'Hosts Returned', format: 'number' },
      { key: 'has_more', label: 'More Hosts Available', format: 'boolean' },
    ],
  },
  async run(context) {
    const auth = context.auth.props;
    const limit = fleetProps.clampLimit({ value: context.propsValue.limit, defaultValue: DEFAULT_LIMIT, max: MAX_LIMIT });
    const fleetId = fleetProps.readOptionalInteger({ value: context.propsValue.fleet_id, name: 'Fleet' });
    const fleetKey = fleetId === undefined ? undefined : (await fleetClient.getMajorVersion(auth)) >= 5 ? 'fleet_id' : 'team_id';
    return listHosts({
      auth,
      limit,
      query: {
        status: context.propsValue.status ?? undefined,
        query: context.propsValue.query?.trim(),
        ...(fleetKey === undefined || fleetId === undefined ? {} : { [fleetKey]: fleetId }),
      },
    });
  },
});

export const fleetHosts = { mapHost, listHosts, hostFields };

async function listHosts({ auth, limit, query }: { auth: FleetCredentials; limit: number; query: Record<string, string | number | undefined> }): Promise<{ hosts: FleetHost[]; count: number; has_more: boolean }> {
  const perPage = Math.min(limit + 1, PAGE_SIZE);
  let hosts: FleetHost[] = [];
  let hasMore = false;
  for (let page = 0; ; page++) {
    const response = await fleetClient.request<unknown>({
      auth,
      method: HttpMethod.GET,
      path: '/hosts',
      queryParams: { ...query, page, per_page: perPage, order_key: 'id', order_direction: 'asc' },
    });
    const body = response.body;
    if (!fleetClient.isRecord(body) || (body['hosts'] !== null && !Array.isArray(body['hosts']))) {
      throw new Error('Fleet returned an unexpected hosts response.');
    }
    const pageHosts = Array.isArray(body['hosts']) ? body['hosts'].filter(fleetClient.isRecord).map(mapHost) : [];
    hosts = [...hosts, ...pageHosts];
    if (hosts.length > limit) {
      hasMore = true;
      break;
    }
    if (pageHosts.length < perPage) {
      break;
    }
  }
  const trimmed = hosts.slice(0, limit);
  return { hosts: trimmed, count: trimmed.length, has_more: hasMore };
}

function mapHost(raw: Record<string, unknown>): FleetHost {
  const str = (key: string): string | null => fleetClient.readString(raw[key]);
  const num = (key: string): number | null => fleetClient.readNumber(raw[key]);
  return {
    id: num('id'),
    hostname: str('hostname'),
    display_name: str('display_name') ?? str('computer_name') ?? str('hostname'),
    computer_name: str('computer_name'),
    platform: str('platform'),
    os_version: str('os_version'),
    status: str('status'),
    hardware_serial: str('hardware_serial'),
    hardware_model: str('hardware_model'),
    uuid: str('uuid'),
    primary_ip: str('primary_ip'),
    primary_mac: str('primary_mac'),
    public_ip: str('public_ip'),
    osquery_version: str('osquery_version'),
    fleet_id: num('fleet_id') ?? num('team_id'),
    fleet_name: str('fleet_name') ?? str('team_name'),
    last_enrolled_at: str('last_enrolled_at'),
    seen_time: str('seen_time'),
    issues_failing_policies_count: fleetClient.isRecord(raw['issues']) ? fleetClient.readNumber(raw['issues']['failing_policies_count']) : null,
  };
}

function hostFields(): OutputSchemaField[] {
  return [
  { key: 'id', label: 'Host ID', format: 'number' },
  { key: 'display_name', label: 'Display Name' },
  { key: 'hostname', label: 'Hostname' },
  { key: 'computer_name', label: 'Computer Name' },
  { key: 'platform', label: 'Platform' },
  { key: 'os_version', label: 'OS Version' },
  { key: 'status', label: 'Status' },
  { key: 'hardware_serial', label: 'Serial Number' },
  { key: 'hardware_model', label: 'Model' },
  { key: 'uuid', label: 'UUID' },
  { key: 'primary_ip', label: 'Primary IP' },
  { key: 'primary_mac', label: 'Primary MAC' },
  { key: 'public_ip', label: 'Public IP' },
  { key: 'osquery_version', label: 'osquery Version' },
  { key: 'fleet_id', label: 'Fleet ID', format: 'number' },
  { key: 'fleet_name', label: 'Fleet Name' },
  { key: 'last_enrolled_at', label: 'Last Enrolled At', format: 'datetime' },
  { key: 'seen_time', label: 'Last Seen', format: 'datetime' },
  { key: 'issues_failing_policies_count', label: 'Failing Policies', format: 'number' },
  ];
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;
const PAGE_SIZE = 100;

export type FleetHost = {
  id: number | null;
  hostname: string | null;
  display_name: string | null;
  computer_name: string | null;
  platform: string | null;
  os_version: string | null;
  status: string | null;
  hardware_serial: string | null;
  hardware_model: string | null;
  uuid: string | null;
  primary_ip: string | null;
  primary_mac: string | null;
  public_ip: string | null;
  osquery_version: string | null;
  fleet_id: number | null;
  fleet_name: string | null;
  last_enrolled_at: string | null;
  seen_time: string | null;
  issues_failing_policies_count: number | null;
};
