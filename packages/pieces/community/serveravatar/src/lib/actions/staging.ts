import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

export const stagingAndCloneActions = [
  serveravatarActions.simple({
    name: 'create_staging_site',
    displayName: 'Create Staging Site',
    description: 'Make a staging copy of an application to try changes on before they go live',
    ai: 'Starts creating a staging copy of one ServerAvatar application and its database on a chosen server, under its own domain. An application has one staging site. It runs in the background: the answer only confirms that it started.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      stagingName: Property.ShortText({
        displayName: 'Staging Site Name',
        description: 'A name for the staging application: letters, numbers, hyphens and underscores.',
        required: true,
      }),
      targetServerId: targetServer({ displayName: 'Staging Server', what: 'staging site' }),
      databaseId: serveravatarProps.database({ description: 'The database of the application, to copy to the staging site.', required: true }),
      ...serveravatarProps.siteDomain(),
      wordpressUrlType: urlScheme(),
    },
    request: (props) => ({
      method: HttpMethod.POST,
      path: `${serveravatarProps.applicationPath(props)}/staging-area`,
      body: {
        staging_area_name: serveravatarProps.need({ value: props['stagingName'], label: 'Staging Site Name' }),
        migration_server_id: idOf({ value: props['targetServerId'], label: 'Staging Server' }),
        database_id: idOf({ value: props['databaseId'], label: 'Database' }),
        ...serveravatarProps.siteDomainBody(props),
        ...schemeBody(props),
      },
    }),
  }),
  serveravatarActions.simple({
    name: 'sync_staging_site',
    displayName: 'Sync Staging Site',
    description: 'Push the staging site of an application to its live site. This overwrites the live site.',
    ai: 'Starts syncing the staging site of one ServerAvatar application to production, which overwrites the live files and database with those of the staging site. What is overwritten cannot be recovered, so take a backup of the live site first. It runs in the background.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: serveravatarProps.onApplication(),
    request: (props) => ({ method: HttpMethod.GET, path: `${serveravatarProps.applicationPath(props)}/sync` }),
  }),
  serveravatarActions.simple({
    name: 'delete_staging_site',
    displayName: 'Delete Staging Site',
    description: 'Remove the staging site of an application. The live site stays.',
    ai: 'Permanently removes the staging site of one ServerAvatar application, with its files and database. The live application is not touched. Fails when the application has no staging site.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: serveravatarProps.onApplication(),
    request: (props) => ({
      method: HttpMethod.DELETE,
      path: `${serveravatarProps.applicationPath(props)}/remove-staging-area`,
    }),
  }),
  serveravatarActions.simple({
    name: 'clone_application',
    displayName: 'Clone Application',
    description: 'Copy an application, its database or both to the same or another server',
    ai: 'Starts cloning one ServerAvatar application (files, database or both) to a chosen server under a new application name and a new database name. Use it to start a new customer site from a template site. It runs in the background: the answer only confirms that it started.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      targetServerId: targetServer({ displayName: 'Server for the Clone', what: 'clone' }),
      type: serveravatarProps.choice({
        displayName: 'What to Clone',
        description: 'The parts of the application to copy.',
        required: true,
        defaultValue: 'application',
        options: [
          { label: 'Files and database', value: 'application' },
          { label: 'Files only', value: 'filesystem' },
          { label: 'Database only', value: 'database' },
        ],
      }),
      newApplicationName: Property.ShortText({
        displayName: 'New Application Name',
        description: 'The name of the copy. Needed when What to Clone includes the files.',
        required: false,
      }),
      databaseId: serveravatarProps.database({
        description: 'The database to copy. Needed when What to Clone includes the database.',
        required: false,
      }),
      newDatabaseName: Property.ShortText({
        displayName: 'New Database Name',
        description: 'The name of the copy of the database. Needed when What to Clone includes the database.',
        required: false,
      }),
      newSystemUsername: Property.ShortText({
        displayName: 'New System User Username',
        description: 'Fill in, together with the password, to give the clone its own new system user. Leave both empty to use an existing system user.',
        required: false,
        advanced: true,
      }),
      newSystemUserPassword: Property.ShortText({
        displayName: 'New System User Password',
        description: 'The password of the new system user. It is not returned by this step.',
        required: false,
        advanced: true,
      }),
      wordpressUrlType: urlScheme(),
    },
    request: (props) => {
      const username = serveravatarApi.text(props['newSystemUsername']);
      const password = serveravatarApi.text(props['newSystemUserPassword']);
      if ((username === undefined) !== (password === undefined)) {
        throw new Error('A new system user needs both a username and a password. Fill in both, or leave both empty.');
      }
      const databaseId = serveravatarApi.text(props['databaseId']);
      return {
        method: HttpMethod.POST,
        path: `${serveravatarProps.serverPath(props)}/site-migrations`,
        body: {
          site_type: 'clone',
          migration_server_id: idOf({ value: props['targetServerId'], label: 'Server for the Clone' }),
          type: serveravatarProps.need({ value: props['type'], label: 'What to Clone' }),
          application_id: idOf({ value: props['applicationId'], label: 'Application' }),
          ...(username === undefined ? { systemUser: 'existing' } : { systemUser: 'new', systemUserInfo: { username, password } }),
          ...serveravatarApi.defined({
            application_name: serveravatarApi.text(props['newApplicationName']),
            database_id: databaseId === undefined ? undefined : serveravatarApi.numericId(databaseId),
            database_name: serveravatarApi.text(props['newDatabaseName']),
          }),
          ...schemeBody(props),
        },
      };
    },
  }),
];

function targetServer({ displayName, what }: { displayName: string; what: string }) {
  return serveravatarProps.server({
    displayName,
    description: `The server to put the ${what} on. It can be the same server as the application.`,
  });
}

function urlScheme() {
  return serveravatarProps.choice({
    displayName: 'WordPress URL Scheme',
    description: 'For a WordPress site: whether the addresses of the copy use https or http. Leave empty for the ServerAvatar default.',
    required: false,
    advanced: true,
    options: [
      { label: 'https', value: 'https' },
      { label: 'http', value: 'http' },
    ],
  });
}

function schemeBody(props: Record<string, unknown>): Record<string, unknown> {
  const scheme = serveravatarApi.text(props['wordpressUrlType']);
  return scheme === undefined ? {} : { wordpressUrlType: scheme === 'https' };
}

function idOf({ value, label }: { value: unknown; label: string }): string | number {
  return serveravatarApi.numericId(serveravatarProps.need({ value, label }));
}
