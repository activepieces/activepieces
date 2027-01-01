import { Property, createAction } from '@activepieces/pieces-framework';
import { makeClient } from '../../common';
import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'update_team',
  classification: 'WRITE',
  displayName: 'Update Team',
  description: 'Renames a team in Clockodo',
  audience: 'both',
  outputSchema: clockodoOutputSchemas.team,
  aiMetadata: {
    description:
      'Renames an existing Clockodo team and optionally sets its leader (user id from Get Users) or removes the leader (remove_leader "yes") for the team identified by its numeric team id (find it with Get Teams). A user who leads a team cannot be deactivated and the team cannot be deleted until the leader is removed. Idempotent: sending the same values again leaves the team unchanged.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Team to update',
      icon: 'users',
      props: ['team_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['name', 'leader_id', 'remove_leader'],
    },
  ],
  props: {
    team_id: Property.ShortText({
      displayName: 'Team ID',
      description: 'From Get Teams.',
      required: true,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'New name. Enter the current one to keep it.',
      required: true,
    }),
    leader_id: Property.ShortText({
      displayName: 'Leader User ID',
      description: 'User ID from Get Users. Empty keeps the leader.',
      placeholder: 'e.g. 489171',
      required: false,
    }),
    remove_leader: Property.StaticDropdown<string, false>({
      displayName: 'Remove Leader',
      description: 'Yes leaves the team without a leader. Clear Leader User ID first.',
      required: false,
      options: {
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.team_id, field: 'Team ID' });
    const name = clockodoRequests.requireValue({ value: (propsValue.name ?? '').trim(), field: 'Name' });
    const leader = clockodoRequests.parseOptionalId({ value: propsValue.leader_id, field: 'Leader User ID' });
    const removeLeader = parseRemoveLeader(propsValue.remove_leader);
    if (removeLeader && leader !== undefined) {
      throw new Error('Set either Leader User ID or Remove Leader = Yes, not both.');
    }
    const request = removeLeader ? { name, leader: null } : leader === undefined ? { name } : { name, leader };
    return makeClient(auth.props).updateTeam({ id, request });
  },
});

function parseRemoveLeader(value: string | undefined | null): boolean {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : value;
  if (text === undefined || text === null || text === '' || text === 'no' || text === 'false') {
    return false;
  }
  if (text === 'yes' || text === 'true') {
    return true;
  }
  throw new Error(`Remove Leader must be "yes" or "no", got "${String(value)}".`);
}
