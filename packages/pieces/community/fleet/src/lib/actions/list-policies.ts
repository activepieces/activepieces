import { createAction, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { fleetPolicyApi } from '../common/policies';
import { fleetProps } from '../common/props';

export const listPoliciesAction = createAction({
  auth: fleetAuth,
  name: 'list_policies',
  classification: 'SEARCH',
  displayName: 'List Policies',
  description: 'Lists Fleet policies with how many hosts pass and fail each one.',
  audience: 'both',
  aiMetadata: {
    description:
      'List Fleet policies (global, or one fleet with Fleet Premium) with their query, platform, critical flag and passing/failing host counts. Use it to find failing compliance checks or a policy ID. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    fleet_id: fleetProps.fleetId({ includeNoFleet: false, description: 'Fleet Premium only. Leave empty for global policies.' }),
    platform: Property.StaticDropdown<string>({
      displayName: 'Platform',
      description: 'Only policies that apply to this platform. Leave empty for all.',
      required: false,
      options: {
        options: [
          { label: 'macOS', value: 'darwin' },
          { label: 'Windows', value: 'windows' },
          { label: 'Linux', value: 'linux' },
          { label: 'ChromeOS', value: 'chrome' },
        ],
      },
    }),
  },
  outputSchema: {
    fields: [
      {
        key: 'policies',
        label: 'Policies',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Policy ID', format: 'number' },
          { key: 'name', label: 'Name' },
          { key: 'description', label: 'Description' },
          { key: 'query', label: 'Query' },
          { key: 'platform', label: 'Platforms' },
          { key: 'critical', label: 'Critical', format: 'boolean' },
          { key: 'passing_host_count', label: 'Passing Hosts', format: 'number' },
          { key: 'failing_host_count', label: 'Failing Hosts', format: 'number' },
          { key: 'fleet_id', label: 'Fleet ID', format: 'number' },
          { key: 'resolution', label: 'Resolution' },
          { key: 'updated_at', label: 'Updated At', format: 'datetime' },
        ],
      },
      { key: 'count', label: 'Policies Returned', format: 'number' },
      { key: 'has_more', label: 'More Policies Available', format: 'boolean' },
    ],
  },
  async run(context) {
    const fleetId = fleetProps.readOptionalInteger({ value: context.propsValue.fleet_id, name: 'Fleet' });
    return fleetPolicyApi.listPolicies({ auth: context.auth.props, fleetId, platform: context.propsValue.platform ?? undefined });
  },
});

export const fleetPolicies = fleetPolicyApi;
