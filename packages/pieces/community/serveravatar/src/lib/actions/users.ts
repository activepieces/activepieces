import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

export const userActions = [
  serveravatarActions.finder({
    name: 'find_system_users',
    displayName: 'Find System Users',
    description: 'List the system users (application users) of a server',
    ai: 'Lists the system users of one ServerAvatar server as rows with username, SSH access and the applications they own. Passwords are left out. Use it to find the ID of a system user.',
    props: serveravatarProps.onServer(),
    path: (props) => systemUsersPath(props),
    query: () => serveravatarApi.PAGED,
  }),
  serveravatarActions.simple({
    name: 'create_system_user',
    displayName: 'Create System User',
    description: 'Create a system user (application user) that can own applications on a server',
    ai: 'Creates a system user on a ServerAvatar server. A system user owns the files of applications and is the login for SFTP and SSH. The password is not returned. A username that is already taken is refused.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onServer(),
      username: Property.ShortText({
        displayName: 'Username',
        description: 'Letters and numbers, at least 5 characters.',
        required: true,
      }),
      password: Property.ShortText({
        displayName: 'Password',
        description: 'At least 8 characters. It is not returned by this step.',
        required: true,
      }),
      publicKey: Property.LongText({
        displayName: 'SSH Public Key',
        description: 'A public key to let this user sign in over SSH without the password, for example the text of an id_rsa.pub file.',
        required: false,
        advanced: true,
      }),
    },
    request: (props) => {
      const password = serveravatarProps.need({ value: props['password'], label: 'Password' });
      return {
        method: HttpMethod.POST,
        path: systemUsersPath(props),
        body: {
          username: serveravatarProps.need({ value: props['username'], label: 'Username' }),
          password,
          password_confirmation: password,
          ...serveravatarApi.defined({ public_key: serveravatarApi.text(props['publicKey']) }),
        },
      };
    },
    key: 'systemUser',
  }),
  serveravatarActions.simple({
    name: 'delete_system_user',
    displayName: 'Delete System User',
    description: 'Delete a system user from a server. A user that still owns an application cannot be deleted.',
    ai: 'Permanently deletes one system user from a ServerAvatar server. ServerAvatar refuses when the user still owns an application: delete those applications first. Fails when the user does not exist.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: {
      ...serveravatarProps.onServer(),
      systemUserId: serveravatarProps.systemUser({ description: 'The system user to delete.', required: true }),
    },
    request: (props) => ({
      method: HttpMethod.POST,
      path: `${systemUsersPath(props)}/delete`,
      body: {
        ids: [serveravatarApi.numericId(serveravatarProps.need({ value: props['systemUserId'], label: 'System User' }))],
      },
    }),
  }),
  serveravatarActions.define({
    name: 'get_control_panel_user',
    displayName: 'Get Control Panel User',
    description: 'Read the control panel login of a server: the customer login of your white-label panel',
    ai: 'Reads the control panel user of one ServerAvatar server (a server has at most one): username, expiry and the address of the panel. The password is left out. Fails with a clear message when the server has none.',
    idempotent: true,
    classification: 'READ',
    props: serveravatarProps.onServer(),
    run: async ({ token, props }) => (await readPanelUser({ token, props })).row,
  }),
  serveravatarActions.simple({
    name: 'create_control_panel_user',
    displayName: 'Create Control Panel User',
    description: 'Give a customer a login to the control panel of a server',
    ai: 'Creates the control panel user of a ServerAvatar server: the login a customer uses in the white-label panel to manage that server, optionally capped at a number of applications and databases. A server has one control panel user. The answer is only a confirmation.',
    idempotent: false,
    classification: 'WRITE',
    props: { ...serveravatarProps.onServer(), ...panelUserFields() },
    request: (props) => ({ method: HttpMethod.POST, path: panelUserPath(props), body: panelUserBody(props) }),
  }),
  serveravatarActions.define({
    name: 'update_control_panel_user',
    displayName: 'Update Control Panel User',
    description: 'Change the username, password or limits of the control panel login of a server',
    ai: 'Replaces the username, password and limits of the control panel user of one ServerAvatar server. ServerAvatar needs both the username and the password on every update. Fails when the server has no control panel user. Safe to retry.',
    idempotent: true,
    classification: 'WRITE',
    props: { ...serveravatarProps.onServer(), ...panelUserFields() },
    run: async ({ token, props }) => {
      const body = panelUserBody(props);
      const { id } = await readPanelUser({ token, props });
      return serveravatarApi.one({
        body: await serveravatarApi.call({ token, method: HttpMethod.PATCH, path: `${panelUserPath(props)}/${id}`, body }),
      });
    },
  }),
  serveravatarActions.define({
    name: 'delete_control_panel_user',
    displayName: 'Delete Control Panel User',
    description: 'Remove the control panel login of a server, so the customer can no longer sign in',
    ai: 'Removes the control panel user of one ServerAvatar server, so that customer login stops working. The applications and databases on the server stay. Fails when the server has no control panel user.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: serveravatarProps.onServer(),
    run: async ({ token, props }) => {
      const { id } = await readPanelUser({ token, props });
      return serveravatarApi.one({
        body: await serveravatarApi.call({ token, method: HttpMethod.DELETE, path: `${panelUserPath(props)}/${id}` }),
      });
    },
  }),
];

function systemUsersPath(props: Record<string, unknown>): string {
  return `${serveravatarProps.serverPath(props)}/system-users`;
}

function panelUserPath(props: Record<string, unknown>): string {
  return `${serveravatarProps.serverPath(props)}/hosting-user`;
}

function panelUserFields() {
  return {
    username: Property.ShortText({
      displayName: 'Username',
      description: 'The username the customer signs in to the control panel with.',
      required: true,
    }),
    password: Property.ShortText({
      displayName: 'Password',
      description: 'The password the customer signs in with. It is not returned by this step.',
      required: true,
    }),
    allowedApplications: Property.Number({
      displayName: 'Allowed Applications',
      description: 'The most applications this user may have on the server, for example 10.',
      required: false,
    }),
    allowedDatabases: Property.Number({
      displayName: 'Allowed Databases',
      description: 'The most databases this user may have on the server, for example 10.',
      required: false,
    }),
  };
}

function panelUserBody(props: Record<string, unknown>): Record<string, unknown> {
  return {
    username: serveravatarProps.need({ value: props['username'], label: 'Username' }),
    password: serveravatarProps.need({ value: props['password'], label: 'Password' }),
    ...serveravatarApi.defined({
      allowed_applications: serveravatarApi.number(props['allowedApplications']),
      allowed_databases: serveravatarApi.number(props['allowedDatabases']),
    }),
  };
}

async function readPanelUser({
  token,
  props,
}: {
  token: string;
  props: Record<string, unknown>;
}): Promise<{ id: string; row: Record<string, unknown> }> {
  const body = await serveravatarApi.call({ token, method: HttpMethod.GET, path: panelUserPath(props) });
  const outer = serveravatarApi.isRecord(body) ? body : {};
  const user = serveravatarApi.isRecord(outer['hostingUser']) ? serveravatarApi.flat(outer['hostingUser']) : {};
  const id = serveravatarApi.text(user['id']);
  if (id === undefined) {
    throw new Error('This server has no control panel user. Use Create Control Panel User first.');
  }
  return { id: encodeURIComponent(id), row: { ...user, panel_domain: serveravatarApi.text(outer['domain']) ?? null } };
}
