import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { successFactorsAuth } from '../auth';
import { successFactorsHttp } from '../common/http';
import {
  SuccessFactorsODataSingleResponse,
  SuccessFactorsUser,
} from '../common/types';

function mapSuccessFactorsUser(user: SuccessFactorsUser) {
  return {
    user_id: user.userId ?? null,
    username: user.username ?? null,
    first_name: user.firstName ?? null,
    last_name: user.lastName ?? null,
    full_name: user.defaultFullName ?? null,
    email: user.email ?? null,
    status: user.status ?? null,
    employee_id: user.empId ?? null,
    department: user.department ?? null,
    division: user.division ?? null,
    title: user.title ?? null,
  };
}

function readUser(body: unknown): SuccessFactorsUser {
  if (typeof body !== 'object' || body === null) {
    throw new Error('SAP SuccessFactors returned an unexpected response for the User entity.');
  }
  const user: unknown = Reflect.get(body, 'd');
  if (typeof user !== 'object' || user === null || Array.isArray(user)) {
    throw new Error('SAP SuccessFactors returned an unexpected response for the User entity.');
  }
  return {
    userId: readNullableString({ source: user, key: 'userId' }),
    username: readNullableString({ source: user, key: 'username' }),
    firstName: readNullableString({ source: user, key: 'firstName' }),
    lastName: readNullableString({ source: user, key: 'lastName' }),
    defaultFullName: readNullableString({ source: user, key: 'defaultFullName' }),
    email: readNullableString({ source: user, key: 'email' }),
    status: readNullableString({ source: user, key: 'status' }),
    empId: readNullableString({ source: user, key: 'empId' }),
    department: readNullableString({ source: user, key: 'department' }),
    division: readNullableString({ source: user, key: 'division' }),
    title: readNullableString({ source: user, key: 'title' }),
  };
}

function readNullableString({
  source,
  key,
}: {
  source: object;
  key: string;
}): string | null {
  const value: unknown = Reflect.get(source, key);
  return typeof value === 'string' ? value : null;
}

const USER_SELECT_FIELDS = [
  'userId',
  'username',
  'firstName',
  'lastName',
  'defaultFullName',
  'email',
  'status',
  'empId',
  'department',
  'division',
  'title',
].join(',');

export const getUser = createAction({
  auth: successFactorsAuth,
  name: 'get_user',
  classification: 'READ',
  displayName: 'Get User',
  description: 'Retrieves a SAP SuccessFactors user by user ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get one SAP SuccessFactors User record by its exact user_id (the userId key, not the username or email). Returns names, email, status, employee ID, department, division and title; fails with a not-found error when no user has that ID. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    user_id: Property.ShortText({
      displayName: 'User ID',
      description: 'The userId of the user, as shown in the User entity.',
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: 'user_id', label: 'User ID' },
      { key: 'username', label: 'Username' },
      { key: 'first_name', label: 'First Name' },
      { key: 'last_name', label: 'Last Name' },
      { key: 'full_name', label: 'Full Name' },
      { key: 'email', label: 'Email', format: 'email' },
      {
        key: 'status',
        label: 'Status',
        description: 'User status, e.g. active, inactive.',
      },
      { key: 'employee_id', label: 'Employee ID' },
      { key: 'department', label: 'Department' },
      { key: 'division', label: 'Division' },
      { key: 'title', label: 'Job Title' },
    ],
  },
  async run(context) {
    const userId = successFactorsHttp.requireNonEmpty({
      value: context.propsValue.user_id,
      fieldName: 'User ID',
    });

    try {
      const response = await successFactorsHttp.apiCall<
        SuccessFactorsODataSingleResponse<SuccessFactorsUser>
      >({
        apiServerUrl: context.auth.props.api_server_url,
        accessToken: context.auth.access_token ?? '',
        method: HttpMethod.GET,
        path: `${successFactorsHttp.ODATA_V2_PATH}/User('${successFactorsHttp.encodeODataKey(userId)}')`,
        queryParams: {
          $format: 'json',
          $select: USER_SELECT_FIELDS,
        },
      });

      return mapSuccessFactorsUser(readUser(response.body));
    } catch (error) {
      if (successFactorsHttp.readErrorStatus(error) === 404) {
        throw new Error(`No SAP SuccessFactors user found with user ID "${userId}".`);
      }
      throw error;
    }
  },
});


export const getUserHelpers = {
  mapSuccessFactorsUser,
  readUser,
};
