import { createAction, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventOperations } from '../common/operations';
import { tarventOutputSchemas } from '../output-schemas';

export const createAudienceGroup = createAction({
  auth: tarventAuth,
  name: 'tarvent_create_audience_group',
  classification: 'WRITE',
  displayName: 'Create Audience Group',
  description: 'Creates an audience group in the selected audience.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates a new static group in a Tarvent audience (name up to 100 characters, optional description up to 255), optionally public so it appears as a question on forms. Use to set up a segment before assigning contacts. Returns the new group with its ID. Not idempotent: each call creates another group, even with the same name.',
    idempotent: false,
  },
  outputSchema: tarventOutputSchemas.audienceGroup,
  propertyGroups: [
    { key: 'group', display: 'section', label: 'Group', icon: 'users', props: ['audienceId', 'name', 'description', 'isPublic'] },
  ],
  props: {
    audienceId: tarventCommon.audienceId(true, 'Audience to create the group in.'),
    name: tarventCommon.name('Group Name', true, 'Up to 100 characters.'),
    description: tarventCommon.name('Group Description', false, 'Shown in forms that ask for groups, if the group is public.'),
    isPublic: Property.StaticDropdown({
      displayName: 'Visibility',
      description: 'Public groups appear in forms that ask for groups.',
      required: true,
      defaultValue: 'false',
      display: 'cards',
      options: {
        options: [
          { label: 'Public', value: 'true', description: 'In forms', icon: 'users' },
          { label: 'Private', value: 'false', description: 'Not in forms', icon: 'user' },
        ],
      },
    }),
  },
  async run(context) {
    return tarventOperations.createAudienceGroup({ auth: context.auth.props, audienceId: context.propsValue.audienceId, name: context.propsValue.name, description: context.propsValue.description, isPublic: String(context.propsValue.isPublic) === 'true' });
  },
});
