import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';

export const listSoftwareAction = createAction({
  auth: fleetAuth,
  name: 'list_software',
  classification: 'SEARCH',
  displayName: 'List Software',
  description: 'Lists software installed across your hosts, most widely installed first.',
  audience: 'both',
  aiMetadata: {
    description:
      'List software titles found on Fleet hosts with host counts, versions and CVE IDs, ordered by most hosts first, optionally searched by name. For software with known vulnerabilities (CVEs), use List Vulnerable Software instead. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({
      displayName: 'Search',
      description: 'Matches the software name (or a CVE ID).',
      placeholder: 'Google Chrome or CVE-2024-1234',
      required: false,
    }),
    limit: fleetProps.limit({ defaultValue: 50, max: 500 }),
  },
  outputSchema: {
    fields: [
      {
        key: 'software_titles',
        label: 'Software',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Software Title ID', format: 'number' },
          { key: 'name', label: 'Name' },
          { key: 'source', label: 'Source' },
          { key: 'hosts_count', label: 'Host Count', format: 'number' },
          { key: 'versions_count', label: 'Version Count', format: 'number' },
          {
            key: 'versions',
            label: 'Versions',
            labelKey: 'version',
            listItems: [
              { key: 'id', label: 'Version ID', format: 'number' },
              { key: 'version', label: 'Version' },
              { key: 'vulnerabilities', label: 'Vulnerabilities (CVE IDs)' },
            ],
          },
        ],
      },
      { key: 'count', label: 'Software Returned', format: 'number' },
      { key: 'has_more', label: 'More Software Available', format: 'boolean' },
    ],
  },
  async run(context) {
    const limit = fleetProps.clampLimit({ value: context.propsValue.limit, defaultValue: 50, max: 500 });
    return listSoftware({
      auth: context.auth.props,
      limit,
      query: context.propsValue.query?.trim(),
    });
  },
});

export const fleetSoftware = { listSoftware, mapTitle };

async function listSoftware({ auth, limit, query }: { auth: FleetCredentials; limit: number; query: string | undefined }): Promise<{ software_titles: SoftwareTitle[]; count: number; has_more: boolean }> {
  const perPage = Math.min(limit, PAGE_SIZE);
  let titles: SoftwareTitle[] = [];
  let hasMore = false;
  for (let page = 0; titles.length < limit; page++) {
    const response = await fleetClient.request<unknown>({
      auth,
      method: HttpMethod.GET,
      path: '/software/titles',
      queryParams: {
        page,
        per_page: perPage,
        order_key: 'hosts_count',
        order_direction: 'desc',
        query,
      },
    });
    const body = response.body;
    const raw = fleetClient.isRecord(body) && Array.isArray(body['software_titles']) ? body['software_titles'].filter(fleetClient.isRecord) : [];
    titles = [...titles, ...raw.map(mapTitle)];
    const meta = fleetClient.isRecord(body) ? body['meta'] : undefined;
    hasMore = fleetClient.isRecord(meta) ? fleetClient.readBoolean(meta['has_next_results']) ?? raw.length === perPage : raw.length === perPage;
    if (!hasMore || raw.length === 0) {
      break;
    }
  }
  const trimmed = titles.slice(0, limit);
  return { software_titles: trimmed, count: trimmed.length, has_more: hasMore || titles.length > limit };
}

function mapTitle(raw: Record<string, unknown>): SoftwareTitle {
  const versions = Array.isArray(raw['versions']) ? raw['versions'].filter(fleetClient.isRecord) : [];
  return {
    id: fleetClient.readNumber(raw['id']),
    name: fleetClient.readString(raw['name']),
    source: fleetClient.readString(raw['source']),
    hosts_count: fleetClient.readNumber(raw['hosts_count']),
    versions_count: fleetClient.readNumber(raw['versions_count']),
    versions: versions.map((version) => ({
      id: fleetClient.readNumber(version['id']),
      version: fleetClient.readString(version['version']),
      vulnerabilities: Array.isArray(version['vulnerabilities']) ? version['vulnerabilities'].filter((cve): cve is string => typeof cve === 'string') : [],
    })),
  };
}

const PAGE_SIZE = 100;

export type SoftwareTitle = {
  id: number | null;
  name: string | null;
  source: string | null;
  hosts_count: number | null;
  versions_count: number | null;
  versions: { id: number | null; version: string | null; vulnerabilities: string[] }[];
};
