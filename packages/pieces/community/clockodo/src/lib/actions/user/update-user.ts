import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, emptyToNull, makeClient } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'update_user',
  classification: 'WRITE',
  displayName: 'Update User',
  description: 'Updates a user in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.user,
  aiMetadata: { description: 'Update an existing Clockodo user identified by their numeric user ID, changing only the fields you supply (name, email, role, team, language, wage type, absence/customer permissions, active flag). Idempotent: re-sending the same values leaves the user unchanged. Requires a user ID; use Create User to add a new one.', idempotent: true },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'User to update',
      icon: 'user',
      props: ['user_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['update_info', 'name', 'email', 'role', 'number', 'wage_type', 'active_status', 'team_id', 'team_status', 'language'],
    },
    {
      key: 'permissions',
      display: 'section',
      label: 'Permissions',
      icon: 'sliders',
      props: ['can_generally_see_absences_status', 'can_generally_manage_absences_status', 'can_add_customers_status'],
    },
  ],
  props: {
    update_info: clockodoCommon.updateInfo(),
    user_id: clockodoCommon.user_id(true, null),
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'e.g. Jane Doe',
      required: false,
      width: 'half',
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'e.g. jane@example.com',
      required: false,
      width: 'half',
    }),
    role: Property.ShortText({
      displayName: 'Role',
      description: 'Enter worker or owner. Finer rights are set in Clockodo.',
      placeholder: 'worker',
      required: false,
    }),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Your own reference number.',
      placeholder: 'e.g. E-042',
      required: false,
      width: 'half',
    }),
    active: clockodoCommon.legacyCheckbox({
      displayName: 'Active',
      statusName: 'Active Status',
    }),
    active_status: clockodoCommon.keepYesNo({
      displayName: 'Active Status',
      description: 'No deactivates the user.',
    }),
    team_id: clockodoCommon.team_id(false),
    team_status: Property.StaticDropdown<string, false>({
      displayName: 'Team Status',
      description: 'Remove from team overrides Team.',
      required: false,
      options: {
        options: [
          { label: 'Keep', value: 'keep' },
          { label: 'Remove from team', value: 'remove' },
        ],
      },
    }),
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
    can_generally_see_absences: clockodoCommon.legacyCheckbox({
      displayName: 'Can See Absences',
      statusName: 'Can See Absences Status',
    }),
    can_generally_see_absences_status: clockodoCommon.keepYesNo({
      displayName: 'Can See Absences Status',
      description: 'Absences of all users. No is ignored if their access group allows it.',
    }),
    can_generally_manage_absences: clockodoCommon.legacyCheckbox({
      displayName: 'Can Manage Absences',
      statusName: 'Can Manage Absences Status',
    }),
    can_generally_manage_absences_status: clockodoCommon.keepYesNo({
      displayName: 'Can Manage Absences Status',
      description: 'Absences of all users.',
    }),
    can_add_customers: clockodoCommon.legacyCheckbox({
      displayName: 'Can Add Customers',
      statusName: 'Can Add Customers Status',
    }),
    can_add_customers_status: clockodoCommon.keepYesNo({
      displayName: 'Can Add Customers Status',
    }),
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.user_id, field: 'User' });
    return makeClient(auth.props).updateUser({
      id,
      request: clockodoRequests.userUpdateBody({
        name: propsValue.name || undefined,
        email: propsValue.email || undefined,
        role: clockodoRequests.parseRole({ value: propsValue.role, required: false }),
        number: emptyToNull(propsValue.number),
        active: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.active, status: propsValue.active_status, field: 'Active Status' }),
        teams_id: clockodoRequests.parseTeamForUpdate({ value: propsValue.team_id, remove: clockodoRequests.parseTeamStatus(propsValue.team_status) }),
        language: propsValue.language || undefined,
        wage_type: propsValue.wage_type ?? undefined,
        can_generally_see_absences: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.can_generally_see_absences, status: propsValue.can_generally_see_absences_status, field: 'Can See Absences Status' }),
        can_generally_manage_absences: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.can_generally_manage_absences, status: propsValue.can_generally_manage_absences_status, field: 'Can Manage Absences Status' }),
        can_add_customers: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.can_add_customers, status: propsValue.can_add_customers_status, field: 'Can Add Customers Status' }),
      }),
    });
  },
});
