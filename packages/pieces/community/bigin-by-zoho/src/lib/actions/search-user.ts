import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { biginApiService } from '../common/request';

export const searchUser = createAction({
  auth: biginAuth,
  name: 'searchUser',
  classification: 'SEARCH',
  displayName: 'Search User',
  description: 'Finds users by email',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyUserSearch,
  propertyGroups: [
    { key: 'user', display: 'section', label: 'User', icon: 'user', props: ['email', 'type'] },
    { key: 'results', display: 'section', label: 'Pages to Check', icon: 'sliders', props: ['page', 'per_page'] },
  ],
  aiMetadata: { description: 'Finds Bigin CRM org users whose email contains the given term (case-insensitive substring match), filtering client-side over the user list; an optional user-type filter (e.g. active, admin, current user) and pagination narrow the fetched set. Use to resolve a user id for assigning records as owner. Idempotent: read-only, repeating the search returns the same matches.', idempotent: true },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Full or partial email address',
      placeholder: 'jane@example.com',
      required: true,
    }),
    type: Property.StaticDropdown({
      displayName: 'User Type',
      description: 'Which users to look through',
      required: false,
      options: {
        options: [
          { label: 'All Users', value: 'AllUsers' },
          { label: 'Active Users', value: 'ActiveUsers' },
          { label: 'Deactivated Users', value: 'DeactiveUsers' },
          { label: 'Confirmed Users', value: 'ConfirmedUsers' },
          { label: 'Not Confirmed Users', value: 'NotConfirmedUsers' },
          { label: 'Deleted Users', value: 'DeletedUsers' },
          { label: 'Active Confirmed Users', value: 'ActiveConfirmedUsers' },
          { label: 'Admin Users', value: 'AdminUsers' },
          { label: 'Active Confirmed Admins', value: 'ActiveConfirmedAdmins' },
          { label: 'Current User', value: 'CurrentUser' },
        ],
      },
    }),
    page: Property.Number({
      displayName: 'Page',
      description: 'Only this page is searched. Starts at 1',
      required: false,
    }),
    per_page: Property.Number({
      displayName: 'Per Page',
      description: 'Users to check, up to 200',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const { access_token, data } = auth;
    const api_domain = data['api_domain'];
    const emailTerm = String(propsValue.email || '').toLowerCase();

    const params: any = {};
    if (propsValue.type) params.type = propsValue.type as string;
    if (propsValue.page) params.page = Number(propsValue.page);
    if (propsValue.per_page) params.per_page = Number(propsValue.per_page);

    const resp = await biginApiService.fetchUsers(access_token, api_domain, params);

    const users = Array.isArray(resp.users) ? resp.users : [];
    const filtered = users.filter((u: any) => String(u.email || '').toLowerCase().includes(emailTerm));

    return {
      message: 'User search completed successfully',
      count: filtered.length,
      data: filtered,
    };
  },
});


