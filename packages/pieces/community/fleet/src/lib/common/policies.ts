import { HttpMethod } from '@activepieces/pieces-common';
import { FleetCredentials, fleetClient } from './client';

export const fleetPolicyApi = { listPolicies, policyRequest, mapPolicy };

async function listPolicies({ auth, fleetId, platform }: { auth: FleetCredentials; fleetId: number | undefined; platform: string | undefined }): Promise<{ policies: FleetPolicy[]; count: number; has_more: boolean }> {
  const majorVersion = await fleetClient.getMajorVersion(auth);
  let version = majorVersion;
  const get = ({ useVersion, page }: { useVersion: number; page: number }) => {
    const request = policyRequest({ majorVersion: useVersion, fleetId });
    return fleetClient.request<unknown>({ auth, method: HttpMethod.GET, path: request.path, queryParams: { ...request.query, page, per_page: POLICY_PAGE_SIZE } });
  };
  let raw: Record<string, unknown>[] = [];
  let hasMore = false;
  for (let page = 0; page < MAX_POLICY_PAGES; page++) {
    const response =
      page === 0
        ? await fleetClient.withVersionFallback({
            majorVersion,
            v5: () => get({ useVersion: 5, page }),
            v4: async () => {
              version = 4;
              return get({ useVersion: 4, page });
            },
          })
        : await get({ useVersion: version, page });
    const body = response.body;
    const pageItems = fleetClient.isRecord(body) && Array.isArray(body['policies']) ? body['policies'].filter(fleetClient.isRecord) : [];
    raw = [...raw, ...pageItems];
    hasMore = pageItems.length === POLICY_PAGE_SIZE;
    if (!hasMore) {
      break;
    }
  }
  if (hasMore) {
    const probe = await get({ useVersion: version, page: MAX_POLICY_PAGES });
    hasMore = fleetClient.isRecord(probe.body) && Array.isArray(probe.body['policies']) && probe.body['policies'].length > 0;
  }
  const policies = raw.map(mapPolicy).filter((policy) => matchesPlatform({ policy, platform }));
  return { policies, count: policies.length, has_more: hasMore };
}

function policyRequest({ majorVersion, fleetId }: { majorVersion: number; fleetId: number | undefined }): { path: string; query: Record<string, string | number | undefined> } {
  if (majorVersion >= 5) {
    return { path: '/policies', query: { fleet_id: fleetId } };
  }
  return fleetId === undefined ? { path: '/global/policies', query: {} } : { path: `/teams/${fleetId}/policies`, query: {} };
}

function mapPolicy(raw: Record<string, unknown>): FleetPolicy {
  return {
    id: fleetClient.readNumber(raw['id']),
    name: fleetClient.readString(raw['name']),
    description: fleetClient.readString(raw['description']),
    query: fleetClient.readString(raw['query']),
    platform: fleetClient.readString(raw['platform']),
    critical: fleetClient.readBoolean(raw['critical']) ?? false,
    passing_host_count: fleetClient.readNumber(raw['passing_host_count']),
    failing_host_count: fleetClient.readNumber(raw['failing_host_count']),
    fleet_id: fleetClient.readNumber(raw['fleet_id']) ?? fleetClient.readNumber(raw['team_id']),
    resolution: fleetClient.readString(raw['resolution']),
    updated_at: fleetClient.readString(raw['updated_at']),
  };
}

function matchesPlatform({ policy, platform }: { policy: FleetPolicy; platform: string | undefined }): boolean {
  if (platform === undefined || platform.length === 0) {
    return true;
  }
  const platforms = (policy.platform ?? '').split(',').map((value) => value.trim()).filter((value) => value.length > 0);
  return platforms.length === 0 || platforms.includes(platform);
}

const POLICY_PAGE_SIZE = 100;
const MAX_POLICY_PAGES = 20;

export type FleetPolicy = {
  id: number | null;
  name: string | null;
  description: string | null;
  query: string | null;
  platform: string | null;
  critical: boolean;
  passing_host_count: number | null;
  failing_host_count: number | null;
  fleet_id: number | null;
  resolution: string | null;
  updated_at: string | null;
};
