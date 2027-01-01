import { createAction, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventOperations } from '../common/operations';
import { tarventOutputSchemas } from '../output-schemas';

export const updateContactGroup = createAction({
  auth: tarventAuth,
  name: 'tarvent_update_contact_group',
  classification: 'WRITE',
  displayName: 'Add or Remove Contact From Group',
  description: 'Adds or removes a contact from an audience group.',
  audience: 'human',
  aiMetadata: {
    description:
      'Adds one Tarvent contact to, or removes it from, one audience group (by audience ID, group ID and contact ID). Use to manage group membership for segmentation. Returns the contact ID, group ID and action. Not marked idempotent: Tarvent may reject adding a contact that is already in the group.',
    idempotent: false,
  },
  outputSchema: tarventOutputSchemas.contactGroup,
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['audienceId', 'contactId'] },
    { key: 'change', display: 'section', label: 'Change', icon: 'users', props: ['action', 'groupId'] },
  ],
  props: {
    audienceId: tarventCommon.audienceId(true, 'Audience the contact and group belong to.'),
    groupId: tarventCommon.audienceGroupId(true, 'Group to add the contact to or remove it from.'),
    contactId: tarventCommon.contactId,
    action: Property.StaticDropdown({
      displayName: 'Action',
      description: 'Add the contact to the group or remove it.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Add', value: 'Add', description: 'Join group', icon: 'users' },
          { label: 'Remove', value: 'Remove', description: 'Leave group', icon: 'trash' },
        ],
      },
    }),
  },
  async run(context) {
    return tarventOperations.setGroupMembership({ auth: context.auth.props, audienceId: context.propsValue.audienceId, groupId: context.propsValue.groupId, contactId: context.propsValue.contactId, add: tarventCommon.isChoice({ value: context.propsValue.action, yes: 'Add', no: 'Remove' }) });
  },
});
