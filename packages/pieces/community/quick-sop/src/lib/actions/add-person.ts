import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from '../common/client';

export const addPersonAction = createAction({
  auth: quickSopAuth,
  name: 'add_person',
  displayName: 'Add Person',
  description: 'Adds a person to your workspace and sends them an invite (needs a read and write key).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Add a new staff member to the Quick SOP workspace. Returns the person, their invite code and, for staff without email, a sign-in PIN.',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({ displayName: 'Name', required: true }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Leave empty for staff who sign in on a shared phone with a PIN.',
      required: false,
    }),
    role: Property.StaticDropdown({
      displayName: 'Role',
      required: false,
      defaultValue: 'staff',
      options: {
        options: [
          { label: 'Staff', value: 'staff' },
          { label: 'Editor', value: 'editor' },
        ],
      },
    }),
    sites: Property.Array({ displayName: 'Sites', required: false }),
    jobRoles: Property.Array({ displayName: 'Job Roles', required: false }),
  },
  async run({ auth, propsValue }) {
    return quickSopClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/people',
      body: {
        name: propsValue.name,
        email: propsValue.email,
        role: propsValue.role,
        sites: propsValue.sites,
        jobRoles: propsValue.jobRoles,
      },
    });
  },
});
