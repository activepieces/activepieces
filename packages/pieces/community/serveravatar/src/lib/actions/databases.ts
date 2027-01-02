import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

export const databaseActions = [
  serveravatarActions.finder({
    name: 'find_databases',
    displayName: 'Find Databases',
    description: 'List the databases of a server or of the whole organization',
    ai: 'Lists ServerAvatar databases as rows with name, size, host and server, for one server or for every server of the organization, optionally only those whose name matches a search text. Use it to find the ID of a database by name.',
    props: {
      ...serveravatarProps.onOrganization(),
      serverId: serveravatarProps.server({
        description: 'Only the databases on this server. Leave empty for the databases of every server in the organization.',
        required: false,
      }),
      search: Property.ShortText({
        displayName: 'Search',
        description: 'Only databases whose name matches this text. Leave empty for all.',
        required: false,
      }),
    },
    path: (props) =>
      `${
        serveravatarApi.text(props['serverId']) === undefined
          ? serveravatarProps.organizationPath(props)
          : serveravatarProps.serverPath(props)
      }/databases`,
    query: (props) => ({
      ...serveravatarApi.PAGED,
      ...serveravatarApi.defined({ search: serveravatarApi.text(props['search']) }),
    }),
  }),
  serveravatarActions.define({
    name: 'create_database',
    displayName: 'Create Database',
    description: 'Create a database and its first user on a server',
    ai: 'Creates a database on a ServerAvatar server together with its first database user, then looks the new database up and returns its row with the ID, so later steps can use it. The password is never returned. A name or username that already exists is refused.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onServer(),
      name: Property.ShortText({
        displayName: 'Database Name',
        description: 'A name for the database. Letters and numbers only.',
        required: true,
      }),
      username: Property.ShortText({
        displayName: 'Database Username',
        description: 'The username of the first user of the database. Letters and numbers, at least 5 characters.',
        required: true,
      }),
      password: Property.ShortText({
        displayName: 'Database Password',
        description: 'The password of that user, at least 8 characters. It is not returned by this step.',
        required: true,
      }),
      ...accessFields(),
    },
    run: async ({ token, props }) => {
      const name = serveravatarProps.need({ value: props['name'], label: 'Database Name' });
      const path = `${serveravatarProps.serverPath(props)}/databases`;
      const answer = await serveravatarApi.call({
        token,
        method: HttpMethod.POST,
        path,
        body: {
          name,
          username: serveravatarProps.need({ value: props['username'], label: 'Database Username' }),
          password: serveravatarProps.need({ value: props['password'], label: 'Database Password' }),
          ...accessBody(props),
        },
      });
      const message = serveravatarApi.one({ body: answer })['message'] ?? null;
      const created = await findDatabase({ token, path, name });
      return created === undefined ? { name, message } : { ...created, message };
    },
  }),
  serveravatarActions.simple({
    name: 'delete_database',
    displayName: 'Delete Database',
    description: 'Delete a database and everything in it from a server. This cannot be undone.',
    ai: 'Permanently deletes one database and all of its data from a ServerAvatar server. It cannot be undone, so take a backup first when the data may be needed again. Fails when the database does not exist.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: {
      ...serveravatarProps.onServer(),
      databaseId: serveravatarProps.database({ description: 'The database to delete.', required: true }),
    },
    request: (props) => ({
      method: HttpMethod.DELETE,
      path: `${serveravatarProps.serverPath(props)}/databases/${serveravatarProps.segment({ value: props['databaseId'], label: 'Database' })}`,
    }),
  }),

  serveravatarActions.define({
    name: 'create_database_user',
    displayName: 'Create Database User',
    description: 'Add another user to a database, with its own password',
    ai: 'Creates one more user for an existing database on a ServerAvatar server, for example a separate login for a second application or for a developer. Returns a confirmation and the username, never the password. A username that already exists is refused.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onServer(),
      databaseId: serveravatarProps.database({ description: 'The database the user gets access to.', required: true }),
      username: Property.ShortText({
        displayName: 'Username',
        description: 'The username of the new database user. Letters and numbers, at least 5 characters.',
        required: true,
      }),
      password: Property.ShortText({
        displayName: 'Password',
        description: 'The password of the new database user, at least 8 characters. It is not returned by this step.',
        required: true,
      }),
      ...accessFields(),
    },
    run: async ({ token, props }) => {
      const username = serveravatarProps.need({ value: props['username'], label: 'Username' });
      const answer = await serveravatarApi.call({
        token,
        method: HttpMethod.POST,
        path: `${serveravatarProps.serverPath(props)}/databases/${serveravatarProps.segment({ value: props['databaseId'], label: 'Database' })}/database-users`,
        body: { username, password: serveravatarProps.need({ value: props['password'], label: 'Password' }), ...accessBody(props) },
      });
      return { username, message: serveravatarApi.one({ body: answer })['message'] ?? null };
    },
  }),
];

async function findDatabase({
  token,
  path,
  name,
}: {
  token: string;
  path: string;
  name: string;
}): Promise<Record<string, unknown> | undefined> {
  try {
    const found = await serveravatarApi.list({
      token,
      path,
      query: { ...serveravatarApi.PAGED, search: name },
      limit: LOOKUP_LIMIT,
    });
    return found.find((row) => row['name'] === name);
  } catch {
    return undefined;
  }
}

function accessFields() {
  return {
      connectionPreference: serveravatarProps.choice({
        displayName: 'Who Can Connect',
        description: 'From where the database user may connect. Leave empty for the ServerAvatar default.',
        required: false,
        advanced: true,
        options: [
          { label: 'Only the server itself (localhost)', value: 'localhost' },
          { label: 'Everywhere', value: 'everywhere' },
          { label: 'Only the IP addresses below', value: 'specific_ip_addresses' },
        ],
      }),
      allowedIps: Property.Array({
        displayName: 'Allowed IP Addresses',
        description: 'The IPv4 addresses that may connect, when Who Can Connect is "Only the IP addresses below".',
        required: false,
        advanced: true,
      }),
  };
}

function accessBody(props: Record<string, unknown>): Record<string, unknown> {
  const allowedIps = serveravatarApi.strings(props['allowedIps']);
  return {
    ...serveravatarApi.defined({ connection_preference: serveravatarApi.text(props['connectionPreference']) }),
    ...(allowedIps.length > 0 ? { hostname: allowedIps } : {}),
  };
}

const LOOKUP_LIMIT = 500;
