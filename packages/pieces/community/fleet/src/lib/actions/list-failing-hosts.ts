import { createAction, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';
import { fleetHosts } from './list-hosts';

export const listPolicyHostsAction = createAction({
  auth: fleetAuth,
  name: 'list_policy_hosts',
  classification: 'SEARCH',
  displayName: 'List Hosts by Policy Result',
  description: 'Lists the hosts that are failing (or passing) one Fleet policy.',
  audience: 'both',
  aiMetadata: {
    description:
      'List the Fleet hosts whose latest result for one policy is failing (default) or passing, optionally limited to one fleet. The policy can be any global or fleet policy; pass its ID from List Policies. Each host has a numeric id; pass it to Get Host, Run Script, Lock Host or Unlock Host as id:<n> (for example id:42). Hosts that have not reported a result for the policy yet are not included. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    policy: fleetProps.policy({ description: 'The policy to check. Lists global policies and, on Fleet Premium, each fleet\'s policies. You can also map a policy ID.' }),
    result: Property.StaticDropdown<string>({
      displayName: 'Result',
      description: 'Return hosts that fail or pass the policy.',
      required: true,
      defaultValue: 'failing',
      options: {
        options: [
          { label: 'Failing', value: 'failing' },
          { label: 'Passing', value: 'passing' },
        ],
      },
    }),
    fleet_id: fleetProps.fleetId(),
    limit: fleetProps.limit({ defaultValue: 50, max: 500 }),
  },
  outputSchema: {
    fields: [
      { key: 'policy_id', label: 'Policy ID', format: 'number' },
      { key: 'result', label: 'Result' },
      { key: 'hosts', label: 'Hosts', labelKey: 'display_name', listItems: fleetHosts.hostFields() },
      { key: 'count', label: 'Hosts Returned', format: 'number' },
      { key: 'has_more', label: 'More Hosts Available', format: 'boolean' },
    ],
  },
  async run(context) {
    return listPolicyHosts({
      auth: context.auth.props,
      policy: context.propsValue.policy,
      result: context.propsValue.result,
      fleetId: context.propsValue.fleet_id,
      limit: context.propsValue.limit,
    });
  },
});

export const fleetPolicyHosts = { validateInput, listPolicyHosts };

async function listPolicyHosts({ auth, policy, result, fleetId, limit }: { auth: FleetCredentials; policy: unknown; result: unknown; fleetId: unknown; limit: unknown }) {
  const input = validateInput({ policyId: policy, result });
  const maxResults = fleetProps.clampLimit({ value: limit, defaultValue: DEFAULT_LIMIT, max: MAX_LIMIT });
  const fleet = fleetProps.readOptionalInteger({ value: fleetId, name: 'Fleet' });
  const fleetKey = fleet === undefined ? undefined : (await fleetClient.getMajorVersion(auth)) >= 5 ? 'fleet_id' : 'team_id';
  const listed = await fleetHosts.listHosts({
    auth,
    limit: maxResults,
    query: {
      policy_id: input.policyId,
      policy_response: input.result,
      ...(fleetKey === undefined || fleet === undefined ? {} : { [fleetKey]: fleet }),
    },
  });
  return { policy_id: input.policyId, result: input.result, ...listed };
}

function validateInput({ policyId, result }: { policyId: unknown; result: unknown }): { policyId: number; result: PolicyResult } {
  const id = fleetProps.readOptionalInteger({ value: policyId, name: 'Policy' });
  if (id === undefined || id === 0) {
    throw new Error('Policy is required. Pick one, or use List Policies to find its ID.');
  }
  const value = result === undefined || result === null || result === '' ? 'failing' : result;
  if (value !== 'failing' && value !== 'passing') {
    throw new Error('Result must be "failing" or "passing".');
  }
  return { policyId: id, result: value };
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

type PolicyResult = 'failing' | 'passing';
