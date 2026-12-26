import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { clockodoCommon, emptyToNull, makeClient } from '../../common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'create_user',
  classification: 'WRITE',
  displayName: 'Create User',
  description: 'Creates a user in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.user,
  aiMetadata: { description: 'Create a new Clockodo user with required name, email, and role, plus optional team, language, wage type, and permissions. Not idempotent: each call adds another user even with the same email, so guard against duplicates. Clockodo does not email the new user; send the invitation from Clockodo if needed. To change an existing user use Update User.', idempotent: false },
  propertyGroups: [
    {
      key: 'user',
      display: 'section',
      label: 'User',
      icon: 'user',
      props: ['name', 'email', 'role', 'number', 'wage_type', 'team_id', 'language'],
    },
    {
      key: 'permissions',
      display: 'section',
      label: 'Permissions',
      icon: 'sliders',
      props: ['can_generally_see_absences', 'can_generally_manage_absences', 'can_add_customers'],
    },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'e.g. Jane Doe',
      required: true,
      width: 'half',
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'e.g. jane@example.com',
      required: true,
      width: 'half',
    }),
    role: Property.ShortText({
      displayName: 'Role',
      description: 'Enter worker or owner. Finer rights are set in Clockodo.',
      placeholder: 'worker',
      required: true,
    }),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Your own reference number.',
      placeholder: 'e.g. E-042',
      required: false,
      width: 'half',
    }),
    team_id: clockodoCommon.team_id(false),
    language: clockodoCommon.language(false),
    wage_type: Property.StaticDropdown({
      displayName: 'Wage Type',
      required: false,
      options: {
        options: [
          { label: 'Salary', value: 1 },
          { label: 'Hourly wage', value: 2 },
        ],
      },
      width: 'half',
    }),
    can_generally_see_absences: Property.Checkbox({
      displayName: 'Can See Absences',
      description: 'Absences of all users. Their access group may already allow this.',
      required: false,
    }),
    can_generally_manage_absences: Property.Checkbox({
      displayName: 'Can Manage Absences',
      description: 'Absences of all users.',
      required: false,
    }),
    can_add_customers: Property.Checkbox({
      displayName: 'Can Add Customers',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    return makeClient(auth.props).createUser(
      clockodoRequests.userCreateBody({
        name: propsValue.name,
        email: propsValue.email,
        role: clockodoRequests.requireValue({ value: clockodoRequests.parseRole({ value: propsValue.role, required: true }), field: 'Role' }),
        number: emptyToNull(propsValue.number),
        teams_id: clockodoRequests.parseOptionalId({ value: propsValue.team_id, field: 'Team' }),
        language: propsValue.language || undefined,
        wage_type: propsValue.wage_type ?? undefined,
        can_generally_see_absences: propsValue.can_generally_see_absences ? true : undefined,
        can_generally_manage_absences: propsValue.can_generally_manage_absences ? true : undefined,
        can_add_customers: propsValue.can_add_customers ? true : undefined,
      })
    );
  },
});
