import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';

export const listVulnerableSoftwareAction = createAction({
  auth: fleetAuth,
  name: 'list_vulnerable_software',
  classification: 'SEARCH',
  displayName: 'List Vulnerable Software',
  description: 'Lists software with known vulnerabilities (CVEs) across your hosts, most widely installed first.',
  audience: 'both',
  aiMetadata: {
    description:
      'List software titles on Fleet hosts that have at least one known CVE, ordered by most hosts first, with versions, host counts and the CVE IDs per title. Optionally filter by fleet, minimum CVSS score or known exploits (those filters need Fleet Premium and apply server-side, but the output holds CVE IDs only; CVSS, EPSS and exploit details are on Fleet\'s vulnerability page for each CVE). Use the CVE list to judge exposure. To see which devices are affected, open the CVE in Fleet; List or Search Hosts cannot filter by software or CVE, its search only matches hostname, serial, UUID, IP or email, so use it to check a device you already know. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    fleet_id: fleetProps.fleetId({ description: 'Fleet Premium only. Only software on hosts in this fleet (called a team on Fleet 4). Leave empty for all hosts.' }),
    min_cvss_score: Property.Number({
      displayName: 'Minimum CVSS Score',
      description: 'Fleet Premium only (a free server answers HTTP 402). Only software with a CVE scored at least this high, from 0 to 10. For example 7 for high and critical. The output lists CVE IDs; open a CVE in Fleet for its score.',
      required: false,
    }),
    known_exploit: fleetProps.yesNo({
      displayName: 'Only Known Exploits',
      description: 'Fleet Premium only (a free server answers HTTP 402). Only software with a CVE listed in the CISA Known Exploited Vulnerabilities catalog.',
      defaultValue: 'no',
    }),
    query: Property.ShortText({
      displayName: 'Search',
      description: 'Matches the software name or a CVE ID.',
      required: false,
    }),
    limit: fleetProps.limit({ defaultValue: 50, max: 500 }),
  },
  outputSchema: {
    fields: [
      {
        key: 'software',
        label: 'Software',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Software Title ID', format: 'number' },
          { key: 'name', label: 'Name' },
          { key: 'source', label: 'Source', description: 'Where Fleet found it, for example deb_packages, apps or programs.' },
          { key: 'hosts_count', label: 'Hosts', format: 'number' },
          { key: 'versions_count', label: 'Versions', format: 'number' },
          {
            key: 'versions',
            label: 'Versions',
            labelKey: 'version',
            listItems: [
              { key: 'id', label: 'Version ID', format: 'number' },
              { key: 'version', label: 'Version' },
              { key: 'cves', label: 'CVE IDs' },
            ],
          },
          { key: 'vulnerabilities', label: 'CVE IDs', description: 'Unique CVE IDs across all versions of this software.' },
        ],
      },
      { key: 'count', label: 'Software Returned', format: 'number' },
      { key: 'has_more', label: 'More Software Available', format: 'boolean' },
    ],
  },
  async run(context) {
    const auth = context.auth.props;
    const limit = fleetProps.clampLimit({ value: context.propsValue.limit, defaultValue: DEFAULT_LIMIT, max: MAX_LIMIT });
    const fleetId = fleetProps.readOptionalInteger({ value: context.propsValue.fleet_id, name: 'Fleet' });
    const minCvssScore = readCvssScore(context.propsValue.min_cvss_score);
    const fleetKey = fleetId === undefined ? undefined : (await fleetClient.getMajorVersion(auth)) >= 5 ? 'fleet_id' : 'team_id';
    return listVulnerableSoftware({
      auth,
      limit,
      query: {
        query: context.propsValue.query?.trim(),
        min_cvss_score: minCvssScore,
        exploit: fleetProps.readYes(context.propsValue.known_exploit) ? 'true' : undefined,
        ...(fleetKey === undefined || fleetId === undefined ? {} : { [fleetKey]: fleetId }),
      },
    });
  },
});

export const fleetVulnerableSoftware = { listVulnerableSoftware, mapVulnerableTitle, readCvssScore };

async function listVulnerableSoftware({ auth, limit, query }: { auth: FleetCredentials; limit: number; query: Record<string, string | number | undefined> }): Promise<{ software: VulnerableSoftware[]; count: number; has_more: boolean }> {
  const perPage = Math.min(limit, PAGE_SIZE);
  let software: VulnerableSoftware[] = [];
  let hasMore = false;
  for (let page = 0; software.length < limit; page++) {
    const response = await fleetClient.request<unknown>({
      auth,
      method: HttpMethod.GET,
      path: '/software/titles',
      queryParams: { ...query, vulnerable: 'true', page, per_page: perPage, order_key: 'hosts_count', order_direction: 'desc' },
    });
    const body = response.body;
    if (!fleetClient.isRecord(body) || (body['software_titles'] !== null && body['software_titles'] !== undefined && !Array.isArray(body['software_titles']))) {
      throw new Error('Fleet returned an unexpected software response. Check that the server URL points to Fleet.');
    }
    const raw = Array.isArray(body['software_titles']) ? body['software_titles'].filter(fleetClient.isRecord) : [];
    software = [...software, ...raw.map(mapVulnerableTitle)];
    const meta = body['meta'];
    hasMore = fleetClient.isRecord(meta) ? fleetClient.readBoolean(meta['has_next_results']) ?? raw.length === perPage : raw.length === perPage;
    if (!hasMore || raw.length === 0) {
      break;
    }
  }
  const trimmed = software.slice(0, limit);
  return { software: trimmed, count: trimmed.length, has_more: hasMore || software.length > limit };
}

function mapVulnerableTitle(raw: Record<string, unknown>): VulnerableSoftware {
  const rawVersions = Array.isArray(raw['versions']) ? raw['versions'].filter(fleetClient.isRecord) : [];
  const versions = rawVersions.map((version) => ({
    id: fleetClient.readNumber(version['id']),
    version: fleetClient.readString(version['version']),
    cves: Array.isArray(version['vulnerabilities']) ? [...new Set(version['vulnerabilities'].map(readCveId).filter((cve): cve is string => cve !== null))] : [],
  }));
  return {
    id: fleetClient.readNumber(raw['id']),
    name: fleetClient.readString(raw['name']),
    source: fleetClient.readString(raw['source']),
    hosts_count: fleetClient.readNumber(raw['hosts_count']),
    versions_count: fleetClient.readNumber(raw['versions_count']),
    versions,
    vulnerabilities: [...new Set(versions.flatMap((version) => version.cves))].sort((x, y) => x.localeCompare(y)),
  };
}

function readCveId(raw: unknown): string | null {
  const value = typeof raw === 'string' ? raw : fleetClient.isRecord(raw) ? fleetClient.readString(raw['cve']) : null;
  const cve = value?.trim() ?? '';
  return cve.length === 0 ? null : cve;
}

function readCvssScore(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10) {
    throw new Error('Minimum CVSS Score must be a number from 0 to 10.');
  }
  return parsed;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;
const PAGE_SIZE = 100;

export type VulnerableSoftware = {
  id: number | null;
  name: string | null;
  source: string | null;
  hosts_count: number | null;
  versions_count: number | null;
  versions: { id: number | null; version: string | null; cves: string[] }[];
  vulnerabilities: string[];
};
