import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

export const applicationActions = [
  serveravatarActions.finder({
    name: 'find_applications',
    displayName: 'Find Applications',
    description: 'List the applications (sites) of a server or of the whole organization',
    ai: 'Lists ServerAvatar applications (sites) as rows with name, primary domain, framework, SSL and whether each is enabled, for one server or for every server of the organization. Use it to find the ID of a site by name or domain. Returns an empty list when there are none.',
    props: {
      ...serveravatarProps.onOrganization(),
      serverId: serveravatarProps.server({
        description: 'Only the applications on this server. Leave empty for the applications of every server in the organization.',
        required: false,
      }),
    },
    path: (props) =>
      `${
        serveravatarApi.text(props['serverId']) === undefined
          ? serveravatarProps.organizationPath(props)
          : serveravatarProps.serverPath(props)
      }/applications`,
  }),
  serveravatarActions.simple({
    name: 'get_application',
    displayName: 'Get Application',
    description: 'Read the details of one application (site)',
    ai: 'Reads one ServerAvatar application: name, primary domain, framework, PHP version and PHP settings. Fails when the application does not exist.',
    idempotent: true,
    classification: 'READ',
    props: serveravatarProps.onApplication(),
    request: (props) => ({ method: HttpMethod.GET, path: serveravatarProps.applicationPath(props) }),
    key: 'application',
  }),
  serveravatarActions.simple({
    name: 'create_wordpress_site',
    displayName: 'Create WordPress Site',
    description: 'Install a new WordPress site on a server',
    ai: 'Installs a new WordPress site on a ServerAvatar server with its domain, system user, database, PHP version and WordPress administrator. Needs either an existing system user or a username and password for a new one. Each call creates a new site, and a second call with the same name or domain is refused.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...siteFields(),
      title: Property.ShortText({ displayName: 'Site Title', description: 'The title of the WordPress site.', required: true }),
      adminUsername: Property.ShortText({
        displayName: 'WordPress Admin Username',
        description: 'The username of the first WordPress administrator.',
        required: true,
      }),
      adminPassword: Property.ShortText({
        displayName: 'WordPress Admin Password',
        description: 'The password of the first WordPress administrator. It is not returned by this step.',
        required: true,
      }),
      adminEmail: Property.ShortText({
        displayName: 'WordPress Admin E-mail',
        description: 'The e-mail address of the first WordPress administrator.',
        required: false,
      }),
      databaseName: Property.ShortText({
        displayName: 'Database Name',
        description: 'A name for the new database of the site. Letters and numbers only.',
        required: true,
      }),
      tablePrefix: Property.ShortText({
        displayName: 'Table Prefix',
        description: 'The prefix of the database tables: letters, numbers and underscores, ending with an underscore, for example wp_.',
        required: false,
        advanced: true,
      }),
      timezone: serveravatarProps.timezone({}),
      siteLanguage: serveravatarProps.language(),
      webroot: webroot(),
      installLitespeedCache: Property.Checkbox({
        displayName: 'Install LiteSpeed Cache Plugin',
        description: 'Turn on when the web server of the server is OpenLiteSpeed.',
        required: false,
        defaultValue: false,
        advanced: true,
      }),
      databaseServerId: Property.Number({
        displayName: 'Remote Database Server ID',
        description: 'The ID of a remote database server to put the database on. Leave empty to use the database of this server.',
        required: false,
        advanced: true,
      }),
      blueprintId: serveravatarProps.blueprint(),
    },
    request: (props) => ({
      method: HttpMethod.POST,
      path: `${serveravatarProps.serverPath(props)}/applications`,
      body: {
        ...siteBody(props),
        method: 'one_click',
        framework: 'wordpress',
        title: serveravatarProps.need({ value: props['title'], label: 'Site Title' }),
        username: serveravatarProps.need({ value: props['adminUsername'], label: 'WordPress Admin Username' }),
        password: serveravatarProps.need({ value: props['adminPassword'], label: 'WordPress Admin Password' }),
        database_name: serveravatarProps.need({ value: props['databaseName'], label: 'Database Name' }),
        install_litespeed_cache_plugin: props['installLitespeedCache'] === true,
        ...serveravatarApi.defined({
          email: serveravatarApi.text(props['adminEmail']),
          db_prefix: serveravatarApi.text(props['tablePrefix']),
          timezone: serveravatarApi.text(props['timezone']),
          site_language: serveravatarApi.text(props['siteLanguage']),
          webroot: serveravatarApi.text(props['webroot']),
          database_server: serveravatarApi.number(props['databaseServerId']),
          wordpress_blueprint_id: serveravatarApi.number(props['blueprintId']),
        }),
      },
    }),
    key: 'application',
  }),
  serveravatarActions.simple({
    name: 'create_custom_application',
    displayName: 'Create Custom Application',
    description: 'Create an empty PHP application on a server, ready for your own files',
    ai: 'Creates an empty custom PHP application on a ServerAvatar server with its domain, system user and PHP version, without installing any software. Use Create WordPress Site for WordPress. Each call creates a new application, and a second call with the same name or domain is refused.',
    idempotent: false,
    classification: 'WRITE',
    props: { ...siteFields(), webroot: webroot() },
    request: (props) => ({
      method: HttpMethod.POST,
      path: `${serveravatarProps.serverPath(props)}/applications`,
      body: {
        ...siteBody(props),
        method: 'custom',
        framework: 'custom',
        ...serveravatarApi.defined({ webroot: serveravatarApi.text(props['webroot']) }),
      },
    }),
    key: 'application',
  }),
  serveravatarActions.switcher({
    name: 'enable_disable_application',
    displayName: 'Enable or Disable Application',
    description: 'Suspend a site by disabling its application, or bring it back by enabling it',
    ai: 'Enables or disables one ServerAvatar application. Disabling suspends the site: visitors can no longer reach it, and its files and database stay as they are. It reads the application first and changes nothing when it is already in the wanted state, so it is safe to retry.',
    noun: 'application',
    props: serveravatarProps.onApplication(),
    path: (props) => serveravatarProps.applicationPath(props),
    key: 'application',
    field: 'active',
  }),
  serveravatarActions.simple({
    name: 'delete_application',
    displayName: 'Delete Application',
    description: 'Delete an application (site) and its files from a server. This cannot be undone.',
    ai: 'Permanently deletes one ServerAvatar application and its files from the server. It cannot be undone, so take a backup first when the site may be needed again; to only suspend a site use Enable or Disable Application. Fails when the application does not exist.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: serveravatarProps.onApplication(),
    request: (props) => ({ method: HttpMethod.DELETE, path: serveravatarProps.applicationPath(props) }),
  }),

  serveravatarActions.simple({
    name: 'deploy_git_changes',
    displayName: 'Deploy Latest Code from Git',
    description: 'Pull the latest commit of the connected Git branch into an application',
    ai: 'Pulls the latest code of the connected Git repository and branch into one ServerAvatar application and deploys it. Only works for an application that was deployed from a Git provider. ServerAvatar refuses while another Git deployment of the application is still running. Each call starts a new deployment.',
    idempotent: false,
    classification: 'WRITE',
    props: serveravatarProps.onApplication(),
    request: (props) => ({ method: HttpMethod.POST, path: `${serveravatarProps.applicationPath(props)}/git/pull` }),
  }),
  serveravatarActions.define({
    name: 'update_php_settings',
    displayName: 'Update PHP Settings',
    description: 'Change the PHP version, limits or process manager of an application. Fields you leave empty keep their current value.',
    ai: 'Changes PHP settings of one ServerAvatar application: PHP version, memory limit, upload and post size, execution and input limits, disabled functions, timezone and the PHP-FPM process manager. It reads the current settings first and sends them back with only the filled fields changed, so empty fields keep their value. Fails before any request when no field is filled. Safe to retry.',
    idempotent: true,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      phpVersion: serveravatarProps.phpVersion({
        required: false,
        description: 'The PHP version to switch the application to. It must be installed on the server. Leave empty to keep the current version.',
      }),
      memoryLimit: phpText({ displayName: 'Memory Limit', what: 'The most memory one script may use, for example 256M.' }),
      uploadMaxFilesize: phpText({ displayName: 'Upload Max Filesize', what: 'The largest file a visitor may upload, for example 128M.' }),
      postMaxSize: phpText({
        displayName: 'Post Max Size',
        what: 'The largest request body PHP accepts, for example 128M. Keep it at least as large as Upload Max Filesize.',
      }),
      maxExecutionTime: phpNumber({ displayName: 'Max Execution Time', what: 'The most seconds one script may run, for example 60.' }),
      maxInputTime: phpNumber({ displayName: 'Max Input Time', what: 'The most seconds one script may spend reading its input, for example 60.' }),
      maxInputVars: phpNumber({ displayName: 'Max Input Vars', what: 'The most input variables one request may send, for example 1600.' }),
      disabledFunctions: Property.LongText({
        displayName: 'Disabled Functions',
        description:
          'The PHP functions the application may not call, separated by commas, for example exec,shell_exec. This replaces the whole current list. Leave empty to keep the current list.',
        required: false,
      }),
      phpTimezone: serveravatarProps.timezone({
        displayName: 'PHP Timezone',
        description: 'The timezone PHP uses for dates. Leave empty to keep the current one.',
        advanced: false,
      }),
      pmType: serveravatarProps.choice({
        displayName: 'Process Manager',
        description:
          'How PHP-FPM starts its worker processes. On demand starts them when a request comes in, Dynamic keeps some ready, Static keeps a fixed number running. Leave empty to keep the current one.',
        required: false,
        advanced: true,
        options: [
          { label: 'On demand', value: 'ondemand' },
          { label: 'Dynamic', value: 'dynamic' },
          { label: 'Static', value: 'static' },
        ],
      }),
      pmMaxChildren: phpNumber({ displayName: 'Max Children', what: 'The most PHP worker processes at one time.', advanced: true }),
      pmMaxRequests: phpNumber({
        displayName: 'Max Requests',
        what: 'How many requests a worker handles before it is replaced. Used by On demand and Dynamic.',
        advanced: true,
      }),
      pmProcessIdleTimeout: phpNumber({
        displayName: 'Process Idle Timeout',
        what: 'The seconds an idle worker waits before it stops. Used by On demand.',
        advanced: true,
      }),
      pmStartServers: phpNumber({ displayName: 'Start Servers', what: 'The workers started with PHP-FPM. Used by Dynamic.', advanced: true }),
      pmMinSpareServers: phpNumber({ displayName: 'Min Spare Servers', what: 'The fewest idle workers to keep ready. Used by Dynamic.', advanced: true }),
      pmMaxSpareServers: phpNumber({ displayName: 'Max Spare Servers', what: 'The most idle workers to keep ready. Used by Dynamic.', advanced: true }),
      pmMaxSpawnRate: phpNumber({
        displayName: 'Max Spawn Rate',
        what: 'The most workers started at once. Used by Dynamic on PHP 8.1 and later.',
        advanced: true,
      }),
    },
    run: async ({ token, props }) => {
      const changes = serveravatarApi.defined({
        ...Object.fromEntries(Object.entries(PHP_TEXT_FIELDS).map(([prop, field]) => [field, serveravatarApi.text(props[prop])])),
        ...Object.fromEntries(Object.entries(PHP_NUMBER_FIELDS).map(([prop, field]) => [field, serveravatarApi.number(props[prop])])),
      });
      if (Object.keys(changes).length === 0) {
        throw new Error('Fill in at least one PHP setting to change.');
      }
      const path = serveravatarProps.applicationPath(props);
      const body = await serveravatarApi.call({ token, method: HttpMethod.GET, path });
      const current = serveravatarApi.isRecord(body) && serveravatarApi.isRecord(body['application']) ? body['application'] : {};
      const settings: Record<string, unknown> = { ...current, ...changes };
      const fields = [
        ...PHP_ALWAYS_SENT,
        ...(PM_FIELDS[String(settings['pm_type'])] ?? []),
        ...(settings['pm_type'] === 'dynamic' && Number(settings['php_version']) >= 8.1 ? ['pm_max_spawn_rate'] : []),
      ];
      return serveravatarApi.one({
        body: await serveravatarApi.call({
          token,
          method: HttpMethod.PATCH,
          path: `${path}/php-settings`,
          body: Object.fromEntries(fields.map((field) => [field, settings[field] ?? null])),
        }),
        key: 'application',
      });
    },
  }),
  serveravatarActions.define({
    name: 'set_basic_authentication',
    displayName: 'Set Basic Authentication',
    description: 'Put a site behind a username and password prompt, or take the prompt away',
    ai: 'Turns HTTP basic authentication on or off for one ServerAvatar application. Enabling makes every visitor enter the given username and password before the site loads, which suits a site that is not ready for the public, and replaces any earlier username and password. It reads the current state first and changes nothing when that is already as wanted, so it is safe to retry. The password is never returned.',
    idempotent: true,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      state: serveravatarProps.choice({
        displayName: 'Enable or Disable',
        description: 'Enable asks every visitor for the username and password below. Disable lets visitors in without them.',
        required: true,
        options: [
          { label: 'Enable', value: 'enable' },
          { label: 'Disable', value: 'disable' },
        ],
      }),
      username: Property.ShortText({
        displayName: 'Username',
        description: 'Needed to enable: the username visitors must enter.',
        required: false,
      }),
      password: Property.ShortText({
        displayName: 'Password',
        description: 'Needed to enable: the password visitors must enter. It is not returned by this step.',
        required: false,
      }),
    },
    run: async ({ token, props }) => {
      const state = serveravatarProps.need({ value: props['state'], label: 'Enable or Disable' });
      if (state !== 'enable' && state !== 'disable') {
        throw new Error('Enable or Disable must be "enable" or "disable".');
      }
      const login =
        state === 'enable'
          ? {
              username: serveravatarProps.need({ value: props['username'], label: 'Username' }),
              password: serveravatarProps.need({ value: props['password'], label: 'Password' }),
            }
          : undefined;
      const path = `${serveravatarProps.applicationPath(props)}/basic-authentication`;
      const body = await serveravatarApi.call({ token, method: HttpMethod.GET, path });
      const current = serveravatarApi.isRecord(body) && serveravatarApi.isRecord(body['basicAuth']) ? body['basicAuth'] : undefined;
      const enabled = current !== undefined && current['enabled'] !== false && serveravatarApi.number(current['enabled']) !== 0;
      if (login !== undefined) {
        if (enabled && current?.['username'] === login.username && current?.['password'] === login.password) {
          return {
            enabled: true,
            changed: false,
            username: login.username,
            message: 'Basic authentication was already on with this username and password.',
          };
        }
        const answer = await serveravatarApi.call({ token, method: HttpMethod.POST, path, body: login });
        return { enabled: true, changed: true, username: login.username, message: serveravatarApi.one({ body: answer })['message'] ?? null };
      }
      const username = serveravatarApi.text(current?.['username']) ?? null;
      if (!enabled) {
        return { enabled: false, changed: false, username, message: 'Basic authentication was already off.' };
      }
      const id = serveravatarApi.text(current?.['id']);
      if (id === undefined) {
        throw new Error('ServerAvatar did not return the ID of the basic authentication, so nothing was changed.');
      }
      const answer = await serveravatarApi.call({ token, method: HttpMethod.PATCH, path: `${path}/${encodeURIComponent(id)}` });
      return { enabled: false, changed: true, username, message: serveravatarApi.one({ body: answer })['message'] ?? null };
    },
  }),
];

function siteFields() {
  return {
    ...serveravatarProps.onServer(),
    name: Property.ShortText({
      displayName: 'Application Name',
      description: 'A name for the application in ServerAvatar, for example acme-site. It must be unique on the server.',
      required: true,
    }),
    ...serveravatarProps.siteDomain(),
    www: Property.Checkbox({
      displayName: 'Add www',
      description: 'Also answer on the www address of the domain.',
      required: false,
      defaultValue: false,
    }),
    systemUserId: serveravatarProps.systemUser({
      description:
        'The system user that owns the files of the application. Leave empty to create a new system user with the username and password below.',
      required: false,
    }),
    newSystemUsername: Property.ShortText({
      displayName: 'New System User Username',
      description: 'Only when System User is empty: the username of the system user to create. Letters and numbers, at least 5 characters.',
      required: false,
    }),
    newSystemUserPassword: Property.ShortText({
      displayName: 'New System User Password',
      description: 'Only when System User is empty: the password of the system user to create, at least 8 characters. It is not returned by this step.',
      required: false,
    }),
    phpVersion: serveravatarProps.phpVersion({}),
  };
}

function siteBody(props: Record<string, unknown>): Record<string, unknown> {
  return {
    name: serveravatarProps.need({ value: props['name'], label: 'Application Name' }),
    ...serveravatarProps.siteDomainBody(props),
    www: props['www'] === true,
    ...ownerBody(props),
    php_version: serveravatarProps.need({ value: props['phpVersion'], label: 'PHP Version' }),
  };
}

function ownerBody(props: Record<string, unknown>): Record<string, unknown> {
  const existing = serveravatarApi.text(props['systemUserId']);
  if (existing !== undefined) {
    return { systemUser: 'existing', systemUserId: serveravatarApi.numericId(existing) };
  }
  const username = serveravatarApi.text(props['newSystemUsername']);
  const password = serveravatarApi.text(props['newSystemUserPassword']);
  if (username === undefined || password === undefined) {
    throw new Error('Choose a System User, or enter a username and a password for a new one.');
  }
  return { systemUser: 'new', systemUserInfo: { username, password } };
}

function webroot() {
  return Property.ShortText({
    displayName: 'Webroot',
    description: 'The folder inside the application that the web server serves, for example public. Leave empty to serve the application folder itself.',
    required: false,
    advanced: true,
  });
}

function phpText({ displayName, what }: { displayName: string; what: string }) {
  return Property.ShortText({ displayName, description: `${what} Leave empty to keep the current value.`, required: false });
}

function phpNumber({ displayName, what, advanced = false }: { displayName: string; what: string; advanced?: boolean }) {
  return Property.Number({ displayName, description: `${what} Leave empty to keep the current value.`, required: false, advanced });
}

const PHP_TEXT_FIELDS = {
  phpVersion: 'php_version',
  memoryLimit: 'memory_limit',
  uploadMaxFilesize: 'upload_max_filesize',
  postMaxSize: 'post_max_size',
  disabledFunctions: 'disabled_functions',
  phpTimezone: 'php_timezone',
  pmType: 'pm_type',
};
const PHP_NUMBER_FIELDS = {
  maxExecutionTime: 'max_execution_time',
  maxInputTime: 'max_input_time',
  maxInputVars: 'max_input_vars',
  pmMaxChildren: 'pm_max_children',
  pmMaxRequests: 'pm_max_requests',
  pmProcessIdleTimeout: 'pm_process_idle_timeout',
  pmStartServers: 'pm_start_servers',
  pmMinSpareServers: 'pm_min_spare_servers',
  pmMaxSpareServers: 'pm_max_spare_servers',
  pmMaxSpawnRate: 'pm_max_spawn_rate',
};
const PHP_ALWAYS_SENT = [
  'php_version',
  'open_basedir',
  'disabled_functions',
  'max_execution_time',
  'max_input_time',
  'max_input_vars',
  'memory_limit',
  'post_max_size',
  'upload_max_filesize',
  'auto_prepend_file',
  'php_timezone',
  'pm_type',
  'pm_max_children',
];
const PM_FIELDS: Record<string, string[]> = {
  ondemand: ['pm_max_requests', 'pm_process_idle_timeout'],
  dynamic: ['pm_max_requests', 'pm_max_spare_servers', 'pm_min_spare_servers', 'pm_start_servers'],
  static: [],
};
