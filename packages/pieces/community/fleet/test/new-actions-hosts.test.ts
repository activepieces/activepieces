import { httpClient } from '@activepieces/pieces-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fleetProps } from '../src/lib/common/props';
import { fleetPolicyHosts } from '../src/lib/actions/list-failing-hosts';

const authProps = { serverUrl: 'https://fleet.example.com', apiToken: 'tok' };

function ok({ body, status = 200 }: { body: unknown; status?: number }) {
  return { status, headers: {}, body };
}

function rawHost({ id }: { id: number }) {
  return {
    id,
    hostname: `host-${id}.local`,
    display_name: `Host ${id}`,
    computer_name: `HOST-${id}`,
    platform: 'darwin',
    os_version: 'macOS 15.1',
    status: 'online',
    hardware_serial: `SER${id}`,
    uuid: `uuid-${id}`,
    primary_ip: '10.0.0.1',
    fleet_id: null,
    team_id: 3,
    team_name: 'Workstations',
    seen_time: '2026-12-15T09:53:17Z',
    issues: { failing_policies_count: 2 },
    memory: 123,
  };
}

function routeRequests({ version, hosts }: { version: string; hosts: unknown[][] }) {
  const pages = [...hosts];
  return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    if (request.url.endsWith('/version')) {
      return ok({ body: { version } });
    }
    return ok({ body: { hosts: pages.shift() ?? [] } });
  });
}

function hostCalls(spy: ReturnType<typeof routeRequests>) {
  return spy.mock.calls.map((call) => call[0]).filter((request) => request.url.endsWith('/hosts'));
}

describe('list_policy_hosts', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends policy_id and policy_response and maps the output', async () => {
    const spy = routeRequests({ version: '5.0.0', hosts: [[rawHost({ id: 7 })]] });
    const output = await fleetPolicyHosts.listPolicyHosts({ auth: authProps, policy: 12, result: 'passing', fleetId: undefined, limit: 5 });
    const calls = hostCalls(spy);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].queryParams).toEqual({ policy_id: '12', policy_response: 'passing', page: '0', per_page: '6', order_key: 'id', order_direction: 'asc' });
    expect(output).toMatchObject({ policy_id: 12, result: 'passing', count: 1, has_more: false, hosts: [{ id: 7, display_name: 'Host 7', fleet_id: 3 }] });
  });

  it('defaults to failing, accepts a mapped string ID and pages past 100', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => rawHost({ id: index + 1 }));
    const spy = routeRequests({ version: '4.62.1', hosts: [firstPage, [rawHost({ id: 101 })]] });
    const output = await fleetPolicyHosts.listPolicyHosts({ auth: authProps, policy: '3', result: undefined, fleetId: 4, limit: 150 });
    const calls = hostCalls(spy);
    expect(calls.map((call) => call.queryParams)).toEqual([
      { policy_id: '3', policy_response: 'failing', team_id: '4', page: '0', per_page: '100', order_key: 'id', order_direction: 'asc' },
      { policy_id: '3', policy_response: 'failing', team_id: '4', page: '1', per_page: '100', order_key: 'id', order_direction: 'asc' },
    ]);
    expect(output).toMatchObject({ policy_id: 3, result: 'failing', count: 101, has_more: false });
  });

  it('validates the policy and result', () => {
    expect(() => fleetPolicyHosts.validateInput({ policyId: undefined, result: 'failing' })).toThrow(/Policy is required/);
    expect(() => fleetPolicyHosts.validateInput({ policyId: 'abc', result: 'failing' })).toThrow(/whole number/);
    expect(() => fleetPolicyHosts.validateInput({ policyId: 1, result: 'broken' })).toThrow(/failing" or "passing/);
  });

  it('builds policy options from GET /policies and falls back to /global/policies', async () => {
    const spy = vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.url.endsWith('/version')) {
        return ok({ body: { version: '5.0.0' } });
      }
      if (request.url.endsWith('/api/v1/fleet/policies')) {
        return Promise.reject({ response: { status: 410, body: { message: 'gone' } } });
      }
      if (request.url.endsWith('/fleets') || request.url.endsWith('/teams')) {
        return Promise.reject({ response: { status: 402, body: { message: 'premium' } } });
      }
      return ok({ body: { policies: [{ id: 1, name: 'Disk encrypted' }, { id: 2, name: null }, { name: 'no id' }] } });
    });
    expect(await fleetProps.listPolicyOptions({ auth: authProps })).toEqual({
      options: [
        { label: 'Disk encrypted', value: 1 },
        { label: 'Policy 2', value: 2 },
      ],
      truncated: false,
    });
    expect(spy.mock.calls.map((call) => call[0].url)).toContain('https://fleet.example.com/api/v1/fleet/global/policies');
  });
});

describe('policy dropdown', () => {
  afterEach(() => vi.restoreAllMocks());

  function premiumFleet({ fleetPolicies }: { fleetPolicies: unknown[] }) {
    return vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.url.endsWith('/version')) {
        return ok({ body: { version: '5.0.0' } });
      }
      if (request.url.endsWith('/fleets')) {
        return ok({ body: { fleets: [{ id: 1, name: 'AP-Test' }] } });
      }
      if (request.queryParams?.['fleet_id'] === '1') {
        return ok({ body: { policies: fleetPolicies } });
      }
      return ok({ body: { policies: [{ id: 1, name: 'Global check', fleet_id: null }] } });
    });
  }

  it('lists global policies, then each fleet policy as "<fleet> / <policy>"', async () => {
    const spy = premiumFleet({ fleetPolicies: [{ id: 4, name: 'Fleet check', fleet_id: 1 }] });
    expect(await fleetProps.policyDropdownState({ auth: authProps, search: undefined })).toEqual({
      disabled: false,
      options: [
        { label: 'Global check', value: 1 },
        { label: 'AP-Test / Fleet check', value: 4 },
      ],
    });
    const policyCalls = spy.mock.calls.map((call) => call[0]).filter((request) => request.url.endsWith('/policies'));
    expect(policyCalls.map((request) => request.queryParams?.['fleet_id'])).toEqual([undefined, '1']);
  });

  it('is searchable (refreshOnSearch), filters by label or ID and keeps a free ID usable', async () => {
    premiumFleet({ fleetPolicies: [{ id: 4, name: 'Fleet check', fleet_id: 1 }] });
    expect((await fleetProps.policyDropdownState({ auth: authProps, search: 'fleet CHECK' })).options).toEqual([{ label: 'AP-Test / Fleet check', value: 4 }]);
    expect((await fleetProps.policyDropdownState({ auth: authProps, search: '1' })).options).toEqual([{ label: 'Global check', value: 1 }]);
    const none = await fleetProps.policyDropdownState({ auth: authProps, search: 'nothing' });
    expect(none.options).toEqual([]);
    expect(none.placeholder).toMatch(/Map a policy ID/);
    const { listPolicyHostsAction } = await import('../src/lib/actions/list-failing-hosts');
    const { policyFailingHostTrigger } = await import('../src/lib/triggers/policy-failed');
    expect(listPolicyHostsAction.props['policy']).toMatchObject({ type: 'DROPDOWN', refreshOnSearch: true, required: true });
    expect(policyFailingHostTrigger.props['policy']).toMatchObject({ type: 'DROPDOWN', refreshOnSearch: true, required: true });
    expect(fleetPolicyHosts.validateInput({ policyId: '4', result: 'failing' })).toEqual({ policyId: 4, result: 'failing' });
  });

  it('shows a "showing first N" note when a policy list is cut', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      if (request.url.endsWith('/fleets')) return ok({ body: { fleets: [] } });
      const p = Number(request.queryParams?.['page']);
      return ok({ body: { policies: Array.from({ length: 100 }, (_, i) => ({ id: p * 100 + i + 1, name: `G${p}-${i}` })) } });
    });
    const cut = await fleetProps.policyDropdownState({ auth: authProps, search: undefined });
    expect(cut.options).toHaveLength(1000);
    expect(cut.placeholder).toBe('Showing the first 1000 policies. Map a policy ID from List Policies for others.');
  });

  it('a 403 on the fleet list still shows global policies; other errors become a disabled reason', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      if (request.url.endsWith('/fleets')) return Promise.reject({ response: { status: 403, body: { message: 'forbidden' } } });
      return ok({ body: { policies: [{ id: 1, name: 'Global check' }] } });
    });
    expect((await fleetProps.policyDropdownState({ auth: authProps, search: undefined })).options).toEqual([{ label: 'Global check', value: 1 }]);
    vi.restoreAllMocks();
    vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
      if (request.url.endsWith('/version')) return ok({ body: { version: '5.0.0' } });
      return Promise.reject({ response: { status: 500, body: { message: 'boom' } } });
    });
    const state = await fleetProps.policyDropdownState({ auth: authProps, search: undefined });
    expect(state.disabled).toBe(true);
    expect(state.placeholder).toMatch(/^Could not load policies/);
  });
});
