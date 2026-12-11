import { afterEach, describe, expect, it, vi } from 'vitest';
import { serveravatar } from '../src';
import { serveravatarAuth } from '../src/lib/auth';
import { serveravatarApi } from '../src/lib/common/client';
import { call, makeContext, makeStore, page, stubApi, TOKEN } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
});

const ORG = '/organizations/5';
const SERVER = `${ORG}/servers/15`;
const APP = `${SERVER}/applications/93`;
const ON_ORG = { organizationId: '5' };
const ON_SERVER = { ...ON_ORG, serverId: '15' };
const ON_APP = { ...ON_SERVER, applicationId: '93' };
const OK = { body: { message: 'Done.' } };
const SITE = { ...ON_SERVER, name: 'acme-site', domain: 'example.com', phpVersion: '8.2' };
const WORDPRESS = { title: 'Acme', adminUsername: 'admin', adminPassword: 'test-admin-password', databaseName: 'acmedb' };

function run({ name, props }: { name: string; props: Record<string, unknown> }) {
  return call({ fn: serveravatar.actions()[name]?.run, ctx: makeContext({ props }) });
}

function loader({ action, prop }: { action: string; prop: string }): unknown {
  const property: unknown = serveravatar.actions()[action]?.props[prop];
  return typeof property === 'object' && property !== null && 'options' in property ? property.options : undefined;
}

function options({ action, prop, values = {} }: { action: string; prop: string; values?: Record<string, unknown> }) {
  return call({ fn: loader({ action, prop }), ctx: { auth: { secret_text: TOKEN }, ...values } });
}

describe('piece', () => {
  it('tags every action and trigger for the builder and for agents', () => {
    const actions = Object.values(serveravatar.actions()).filter((action) => action.name !== 'custom_api_call');
    expect(actions.map((action) => action.name).sort()).toEqual(
      [
        'find_servers',
        'get_server',
        'get_server_resource_usage',
        'get_server_services',
        'restart_service',
        'restart_server',
        'find_applications',
        'get_application',
        'create_wordpress_site',
        'create_custom_application',
        'enable_disable_application',
        'delete_application',
        'find_application_domains',
        'add_application_domain',
        'remove_application_domain',
        'set_primary_domain',
        'install_ssl_certificate',
        'get_ssl_certificate',
        'remove_ssl_certificate',
        'set_force_https',
        'find_databases',
        'create_database',
        'delete_database',
        'find_system_users',
        'create_system_user',
        'delete_system_user',
        'get_control_panel_user',
        'create_control_panel_user',
        'update_control_panel_user',
        'delete_control_panel_user',
        'find_backups',
        'create_backup',
        'restore_backup',
        'get_backup_download_link',
        'find_cron_jobs',
        'create_cron_job',
        'enable_disable_cron_job',
        'delete_cron_job',
        'create_wordpress_login_link',
        'get_wordpress_summary',
        'update_wordpress',
        'clear_wordpress_cache',
        'create_staging_site',
        'sync_staging_site',
        'delete_staging_site',
        'clone_application',
        'deploy_git_changes',
        'create_database_user',
        'update_php_settings',
        'set_basic_authentication',
        'unban_ip',
        'add_firewall_rule',
        'wordpress_search_replace',
        'set_wordpress_plugin_state',
      ].sort()
    );
    expect(Object.keys(serveravatar.actions())).toContain('custom_api_call');
    for (const action of actions) {
      expect(action.audience, action.name).toBe('both');
      expect(action.classification, action.name).toBeDefined();
      expect(action.aiMetadata?.description.length, action.name).toBeGreaterThan(40);
      expect(typeof action.aiMetadata?.idempotent, action.name).toBe('boolean');
    }
    expect(actions.filter((action) => action.classification === 'DESTRUCTIVE').map((action) => action.name).sort()).toEqual([
      'delete_application',
      'delete_control_panel_user',
      'delete_cron_job',
      'delete_database',
      'delete_staging_site',
      'delete_system_user',
      'remove_application_domain',
      'remove_ssl_certificate',
      'restore_backup',
      'sync_staging_site',
      'wordpress_search_replace',
    ]);
    expect(serveravatar.actions()['restart_service']?.props['service']).toMatchObject({ required: true, defaultValue: undefined });
    expect(serveravatar.actions()['enable_disable_application']?.props['state']).toMatchObject({ required: true, defaultValue: undefined });
    const triggers = Object.values(serveravatar.triggers());
    expect(triggers.map((trigger) => trigger.name).sort()).toEqual(['new_application', 'new_backup', 'new_server', 'server_status_changed']);
    for (const trigger of triggers) {
      expect(trigger.classification, trigger.name).toBe('READ');
      expect(trigger.aiMetadata?.description.length, trigger.name).toBeGreaterThan(40);
      expect(Object.keys(trigger.sampleData ?? {}).length, trigger.name).toBeGreaterThan(5);
    }
  });
});

describe('connection', () => {
  it('checks the token by listing organizations, and explains a refused token', async () => {
    const calls = stubApi({ 'GET /organizations': { body: { organizations: [] } } });
    expect(await call({ fn: serveravatarAuth.validate, ctx: { auth: TOKEN } })).toEqual({ valid: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'GET', origin: 'https://api.serveravatar.com', path: '/organizations' });
    expect(calls[0].headers['authorization']).toBe(`Bearer ${TOKEN}`);

    stubApi({ 'GET /organizations': { status: 401, body: { message: 'Unauthenticated.' } } });
    expect(await call({ fn: serveravatarAuth.validate, ctx: { auth: TOKEN } })).toEqual({
      valid: false,
      error: expect.stringContaining('ServerAvatar did not accept the API token'),
    });
  });
});

describe('servers', () => {
  it('find_servers follows the pages, gives every row the same keys and leaves secrets out', async () => {
    const first = { id: 14, organization_id: 5, name: 'acme-server', ip: '203.0.113.10', tags: [], latest_monitor_log: { cpu: 3.5 }, redis_password: 'test-redis-password' };
    const second = { id: 15, name: 'beta-server', ip: '203.0.113.11', healthStatus: 'Good' };
    const calls = stubApi({
      [`GET ${ORG}/servers`]: (request) =>
        request.query['page'] === '2'
          ? { body: { servers: page({ rows: [second], current: 2, last: 2 }) } }
          : { body: { servers: page({ rows: [first], last: 2 }) } },
    });
    expect(await run({ name: 'find_servers', props: ON_ORG })).toEqual([
      { id: 14, organization_id: 5, name: 'acme-server', ip: '203.0.113.10', tags: '', latest_monitor_log_cpu: 3.5, health_status: null },
      { id: 15, organization_id: null, name: 'beta-server', ip: '203.0.113.11', tags: null, latest_monitor_log_cpu: null, health_status: 'Good' },
    ]);
    expect(calls.map((request) => request.query)).toEqual([
      { pagination: '1', per_page: '100' },
      { pagination: '1', per_page: '100', page: '2' },
    ]);
    expect(calls[0].headers).toMatchObject({ authorization: `Bearer ${TOKEN}`, accept: 'application/json' });
  });

  it('find_servers stops at Maximum Results without asking for more pages', async () => {
    const calls = stubApi({ [`GET ${ORG}/servers`]: { body: { servers: page({ rows: [{ id: 14 }, { id: 15 }], last: 3 }) } } });
    expect(await run({ name: 'find_servers', props: { ...ON_ORG, limit: 1 } })).toEqual([{ id: 14 }]);
    expect(calls).toHaveLength(1);
  });

  it('get_server, get_server_resource_usage and get_server_services return flat fields', async () => {
    stubApi({
      [`GET ${SERVER}`]: { body: { server: { id: 15, name: 'acme-server', redis_password: 'test-redis-password', php_versions: ['8.2', '8.3'] } } },
      [`GET ${SERVER}/usage`]: {
        body: { disk: { total: 100, usage: 40 }, memory: { total: 2048, available: 1024 }, serverLoad: 0.2, cores: 2, serverInfo: { nodeVersion: 'v20', restartRequired: false } },
      },
      [`GET ${SERVER}/services`]: { body: { services: [{ name: 'nginx', status: 'running', resourceUsage: { ram: '12 MB', cpu: '0.1' } }, { name: 'mysql', status: 'stopped' }] } },
    });
    expect(await run({ name: 'get_server', props: ON_SERVER })).toEqual({ id: 15, name: 'acme-server', php_versions: '8.2, 8.3' });
    expect(await run({ name: 'get_server_resource_usage', props: ON_SERVER })).toEqual({
      disk_total: 100,
      disk_usage: 40,
      memory_total: 2048,
      memory_available: 1024,
      server_load: 0.2,
      cores: 2,
      server_info_node_version: 'v20',
      server_info_restart_required: false,
    });
    expect(await run({ name: 'get_server_services', props: ON_SERVER })).toEqual([
      { name: 'nginx', status: 'running', resource_usage_ram: '12 MB', resource_usage_cpu: '0.1' },
      { name: 'mysql', status: 'stopped', resource_usage_ram: null, resource_usage_cpu: null },
    ]);
  });

  it('restart_service names the service and the action, and restart_server restarts only the chosen server', async () => {
    const calls = stubApi({ [`POST ${SERVER}/services`]: OK, [`GET ${SERVER}/restart`]: { body: { message: 'Server successfully restarted.' } } });
    expect(await run({ name: 'restart_service', props: { ...ON_SERVER, service: 'php8.3-fpm', action: 'reload' } })).toEqual({ message: 'Done.' });
    expect(calls[0].body).toEqual({ service: 'php8.3-fpm', action: 'reload' });
    expect(await run({ name: 'restart_server', props: ON_SERVER })).toEqual({ message: 'Server successfully restarted.' });
    await expect(run({ name: 'restart_service', props: { ...ON_SERVER, action: 'restart' } })).rejects.toThrow('Service is required.');
    await expect(run({ name: 'restart_server', props: ON_ORG })).rejects.toThrow('Server is required.');
    expect(calls).toHaveLength(2);
  });
});

describe('applications', () => {
  it('find_applications lists one server or the whole organization', async () => {
    const applications = { body: { applications: page({ rows: [{ id: 93, name: 'acme-site', primary_domain: 'example.com', active: 1 }] }) } };
    const calls = stubApi({ [`GET ${ORG}/applications`]: applications, [`GET ${SERVER}/applications`]: applications });
    expect(await run({ name: 'find_applications', props: ON_ORG })).toEqual([{ id: 93, name: 'acme-site', primary_domain: 'example.com', active: 1 }]);
    await run({ name: 'find_applications', props: ON_SERVER });
    expect(calls.map((request) => request.path)).toEqual([`${ORG}/applications`, `${SERVER}/applications`]);
    expect(calls[0].query).toEqual({ per_page: '100' });
  });

  it('get_application reads one application and delete_application deletes only that one', async () => {
    const calls = stubApi({
      [`GET ${APP}`]: {
        body: {
          application: {
            id: 93,
            name: 'acme-site',
            framework: 'wordpress',
            php_version: '8.2',
            object_cache_pro_license_key: 'test-licence-key',
            system_user: { id: 7, username: 'acmeuser', password: 'test-system-password', public_key: 'test-public-key' },
          },
          gitDeployment: { ssh_key: 'test-ssh-key', branch: 'main' },
          server: { id: 15 },
        },
      },
      [`DELETE ${APP}`]: { body: { message: 'Application deleted successfully.' } },
    });
    expect(await run({ name: 'get_application', props: ON_APP })).toEqual({
      id: 93,
      name: 'acme-site',
      framework: 'wordpress',
      php_version: '8.2',
      system_user_id: 7,
      system_user_username: 'acmeuser',
      system_user_public_key: 'test-public-key',
    });
    expect(
      serveravatarApi.flat({
        key: 'test-panel-key',
        object_cache_pro_license_key: 'test-licence-key',
        gitDeployment: { ssh_key: 'test-ssh-key', branch: 'main' },
        privateKey: 'test-private-key',
        public_key: 'test-public-key',
      })
    ).toEqual({ git_deployment_branch: 'main', public_key: 'test-public-key' });
    expect(await run({ name: 'delete_application', props: ON_APP })).toEqual({ message: 'Application deleted successfully.' });
    await expect(run({ name: 'delete_application', props: ON_SERVER })).rejects.toThrow('Application is required.');
    expect(calls).toHaveLength(2);
  });

  it('create_wordpress_site sends the site with a new system user and returns no password', async () => {
    const calls = stubApi({
      [`POST ${SERVER}/applications`]: {
        body: { message: 'Application creation started.', application: { id: 94, system_user_id: 7, name: 'acme-site', primary_domain: 'example.com', password: 'test-admin-password' } },
      },
    });
    const result = await run({
      name: 'create_wordpress_site',
      props: { ...SITE, ...WORDPRESS, www: true, newSystemUsername: 'acmeuser', newSystemUserPassword: 'test-system-password', adminEmail: 'jane@example.com' },
    });
    expect(calls[0].body).toEqual({
      name: 'acme-site',
      temp_domain: false,
      hostname: 'example.com',
      www: true,
      systemUser: 'new',
      systemUserInfo: { username: 'acmeuser', password: 'test-system-password' },
      php_version: '8.2',
      method: 'one_click',
      framework: 'wordpress',
      title: 'Acme',
      username: 'admin',
      password: 'test-admin-password',
      email: 'jane@example.com',
      database_name: 'acmedb',
      install_litespeed_cache_plugin: false,
    });
    expect(result).toEqual({ id: 94, system_user_id: 7, name: 'acme-site', primary_domain: 'example.com', message: 'Application creation started.' });
  });

  it('create_wordpress_site sends a temporary domain, an existing system user and the advanced options', async () => {
    const calls = stubApi({ [`POST ${SERVER}/applications`]: OK });
    await run({
      name: 'create_wordpress_site',
      props: {
        ...SITE,
        ...WORDPRESS,
        temporaryDomain: true,
        domain: 'acme-test',
        systemUserId: '7',
        tablePrefix: 'wp_',
        timezone: 'Asia/Kolkata',
        siteLanguage: 'Afrikaans',
        webroot: 'public',
        installLitespeedCache: true,
        databaseServerId: 3,
        blueprintId: '12',
      },
    });
    expect(calls[0].body).toMatchObject({
      temp_domain: true,
      temp_sub_domain_name: 'acme-test',
      www: false,
      systemUser: 'existing',
      systemUserId: 7,
      db_prefix: 'wp_',
      timezone: 'Asia/Kolkata',
      site_language: 'Afrikaans',
      webroot: 'public',
      install_litespeed_cache_plugin: true,
      database_server: 3,
      wordpress_blueprint_id: 12,
    });
    expect(calls[0].body).not.toHaveProperty('hostname');
    expect(calls[0].body).not.toHaveProperty('systemUserInfo');
  });

  it('create_custom_application sends an empty PHP application, and needs a system user before it calls ServerAvatar', async () => {
    const calls = stubApi({ [`POST ${SERVER}/applications`]: OK });
    await run({ name: 'create_custom_application', props: { ...SITE, phpVersion: '8.3', systemUserId: '7' } });
    expect(calls[0].body).toEqual({
      name: 'acme-site',
      temp_domain: false,
      hostname: 'example.com',
      www: false,
      systemUser: 'existing',
      systemUserId: 7,
      php_version: '8.3',
      method: 'custom',
      framework: 'custom',
    });
    await expect(run({ name: 'create_custom_application', props: { ...SITE, newSystemUsername: 'acmeuser' } })).rejects.toThrow(
      'Choose a System User, or enter a username and a password for a new one.'
    );
    expect(calls).toHaveLength(1);
  });

  it('enable_disable_application toggles only when the application is not already in the wanted state', async () => {
    let active: unknown = 1;
    const calls = stubApi({
      [`GET ${APP}`]: () => ({ body: { application: { id: 93, name: 'acme-site', active } } }),
      [`GET ${APP}/toggle`]: { body: { message: 'Application disabled successfully!' } },
    });
    expect(await run({ name: 'enable_disable_application', props: { ...ON_APP, state: 'disable' } })).toEqual({
      id: 93,
      name: 'acme-site',
      enabled: false,
      changed: true,
      message: 'Application disabled successfully!',
    });
    expect(calls.map((request) => request.path)).toEqual([APP, `${APP}/toggle`]);

    active = 0;
    expect(await run({ name: 'enable_disable_application', props: { ...ON_APP, state: 'disable' } })).toMatchObject({
      enabled: false,
      changed: false,
      message: 'The application was already disabled.',
    });
    expect(calls).toHaveLength(3);

    active = undefined;
    await expect(run({ name: 'enable_disable_application', props: { ...ON_APP, state: 'enable' } })).rejects.toThrow(
      'ServerAvatar did not say whether the application is enabled, so nothing was changed.'
    );
    await expect(run({ name: 'enable_disable_application', props: ON_APP })).rejects.toThrow('Enable or Disable is required.');
    expect(calls.filter((request) => request.path.endsWith('/toggle'))).toHaveLength(1);
  });
});

describe('domains and SSL', () => {
  it('find, add and remove application domains', async () => {
    const calls = stubApi({
      [`GET ${APP}/application-domains`]: { body: { applicationDomains: page({ rows: [{ id: 31, domain: 'example.com', dns_propagation: 1, autossl: 1 }] }) } },
      [`POST ${APP}/application-domains`]: { body: { message: 'Domain added.', application_domain: { id: 32, application_id: 93, domain: 'shop.example.com' } } },
      [`DELETE ${APP}/application-domains/32`]: OK,
    });
    expect(await run({ name: 'find_application_domains', props: ON_APP })).toEqual([{ id: 31, domain: 'example.com', dns_propagation: 1, autossl: 1 }]);
    expect(await run({ name: 'add_application_domain', props: { ...ON_APP, domain: ' shop.example.com ' } })).toEqual({
      id: 32,
      application_id: 93,
      domain: 'shop.example.com',
      message: 'Domain added.',
    });
    expect(calls[1].body).toEqual({ domain: 'shop.example.com' });
    expect(await run({ name: 'remove_application_domain', props: { ...ON_APP, domainId: '32' } })).toEqual({ message: 'Done.' });
    await expect(run({ name: 'remove_application_domain', props: ON_APP })).rejects.toThrow('Domain is required.');
  });

  it('set_primary_domain sends the WordPress switches', async () => {
    const calls = stubApi({ [`PATCH ${APP}/application-domains/32`]: { body: { primary_domain: 'shop.example.com', message: 'Primary domain updated.' } } });
    expect(await run({ name: 'set_primary_domain', props: { ...ON_APP, domainId: '32', updateWordpressUrls: true, forceHttps: true } })).toEqual({
      primary_domain: 'shop.example.com',
      message: 'Primary domain updated.',
    });
    await run({ name: 'set_primary_domain', props: { ...ON_APP, domainId: '32', forceHttps: true } });
    expect(calls.map((request) => request.body)).toEqual([{ is_wordpress_url_update: true, forceHttps: true }, { is_wordpress_url_update: false }]);
  });

  it('install_ssl_certificate sends an automatic or a custom certificate, and refuses a custom one without its key', async () => {
    const calls = stubApi({ [`POST ${APP}/ssl`]: { body: { message: 'SSL certificate installed.' } } });
    const custom = { certificate: 'test-certificate', privateKey: 'test-private-key', chainFile: 'test-chain' };
    await run({ name: 'install_ssl_certificate', props: { ...ON_APP, sslType: 'automatic', forceHttps: true, ...custom } });
    const result = await run({ name: 'install_ssl_certificate', props: { ...ON_APP, sslType: 'custom', ...custom } });
    expect(calls.map((request) => request.body)).toEqual([
      { ssl_type: 'automatic', force_https: true },
      { ssl_type: 'custom', force_https: false, ssl_certificate: 'test-certificate', private_key: 'test-private-key', chain_file: 'test-chain' },
    ]);
    expect(result).toEqual({ message: 'SSL certificate installed.' });
    await expect(run({ name: 'install_ssl_certificate', props: { ...ON_APP, sslType: 'custom', certificate: 'test-certificate' } })).rejects.toThrow(
      'A custom certificate needs the Certificate and the Private Key.'
    );
    expect(calls).toHaveLength(2);
  });

  it('get_ssl_certificate returns flat certificate fields and remove_ssl_certificate uninstalls it', async () => {
    const calls = stubApi({
      [`GET ${APP}/ssl`]: {
        body: { installed: true, forceHttps: false, certificateInfo: { issuer: 'Test CA', domains: ['example.com', 'www.example.com'], expires_on: '2027-02-01', is_expired: false, validity_left: 55 } },
      },
      [`DELETE ${APP}/ssl`]: OK,
    });
    expect(await run({ name: 'get_ssl_certificate', props: ON_APP })).toEqual({
      installed: true,
      force_https: false,
      certificate_info_issuer: 'Test CA',
      certificate_info_domains: 'example.com, www.example.com',
      certificate_info_expires_on: '2027-02-01',
      certificate_info_is_expired: false,
      certificate_info_validity_left: 55,
    });
    expect(await run({ name: 'remove_ssl_certificate', props: ON_APP })).toEqual({ message: 'Done.' });
    expect(calls[1].method).toBe('DELETE');
  });

  it('set_force_https reads the state first and writes only when it differs', async () => {
    let forceHttps: unknown = 1;
    const calls = stubApi({
      [`GET ${APP}/ssl`]: () => ({ body: { installed: true, forceHttps, certificateInfo: { issuer: 'Test CA' } } }),
      [`GET ${APP}/ssl/force-https`]: { body: { message: 'HTTP to HTTPS redirection enabled.' } },
      [`GET ${APP}/ssl/stop-force-https`]: { body: { message: 'HTTP to HTTPS redirection disabled.' } },
    });
    expect(await run({ name: 'set_force_https', props: { ...ON_APP, state: 'on' } })).toEqual({ force_https: true, changed: false, message: 'Force HTTPS was already on.' });
    expect(calls.map((request) => request.path)).toEqual([`${APP}/ssl`]);

    expect(await run({ name: 'set_force_https', props: { ...ON_APP, state: 'off' } })).toEqual({
      force_https: false,
      changed: true,
      message: 'HTTP to HTTPS redirection disabled.',
    });
    expect(calls.map((request) => request.path)).toEqual([`${APP}/ssl`, `${APP}/ssl`, `${APP}/ssl/stop-force-https`]);

    forceHttps = false;
    expect(await run({ name: 'set_force_https', props: { ...ON_APP, state: 'off' } })).toMatchObject({ force_https: false, changed: false, message: 'Force HTTPS was already off.' });
    expect(await run({ name: 'set_force_https', props: { ...ON_APP, state: 'on' } })).toMatchObject({ force_https: true, changed: true });
    expect(calls.filter((request) => request.path.endsWith('force-https')).map((request) => request.path)).toEqual([`${APP}/ssl/stop-force-https`, `${APP}/ssl/force-https`]);
  });

  it('set_force_https refuses an unknown state before any request and passes on why ServerAvatar refused', async () => {
    const calls = stubApi({
      [`GET ${APP}/ssl`]: { body: { installed: false, forceHttps: 0 } },
      [`GET ${APP}/ssl/force-https`]: { status: 500, body: { message: 'Application does not have SSL Certificate installed!' } },
    });
    await expect(run({ name: 'set_force_https', props: { ...ON_APP, state: 'maybe' } })).rejects.toThrow('Force HTTPS must be "on" or "off".');
    expect(calls).toHaveLength(0);
    await expect(run({ name: 'set_force_https', props: { ...ON_APP, state: 'on' } })).rejects.toThrow(
      'ServerAvatar could not do that: Application does not have SSL Certificate installed!'
    );
  });
});

describe('databases', () => {
  it('find_databases searches one server, or reads the plain list of the whole organization', async () => {
    const database = { id: 51, server_id: 15, name: 'acmedb', size: 0.13, usersCount: 1 };
    const flat = { id: 51, server_id: 15, name: 'acmedb', size: 0.13, users_count: 1 };
    const calls = stubApi({
      [`GET ${SERVER}/databases`]: { body: { databases: page({ rows: [database] }) } },
      [`GET ${ORG}/databases`]: { body: { databases: [database] } },
    });
    expect(await run({ name: 'find_databases', props: { ...ON_SERVER, search: 'acme' } })).toEqual([flat]);
    expect(await run({ name: 'find_databases', props: ON_ORG })).toEqual([flat]);
    expect(calls.map((request) => [request.path, request.query])).toEqual([
      [`${SERVER}/databases`, { pagination: '1', per_page: '100', search: 'acme' }],
      [`${ORG}/databases`, { pagination: '1', per_page: '100' }],
    ]);
  });

  it('create_database sends the user and who can connect, then returns the row of the new database with its ID', async () => {
    const calls = stubApi({
      [`POST ${SERVER}/databases`]: { body: { message: 'Database has been created successfully.' } },
      [`GET ${SERVER}/databases`]: {
        body: {
          databases: page({
            rows: [
              { id: 52, server_id: 15, name: 'acmedb2', size: 0 },
              { id: 51, server_id: 15, name: 'acmedb', size: 0, database_type: 'mysql', remote_access: false, password: 'test-database-password' },
            ],
          }),
        },
      },
      [`DELETE ${SERVER}/databases/51`]: OK,
    });
    expect(
      await run({
        name: 'create_database',
        props: { ...ON_SERVER, name: 'acmedb', username: 'acmeuser', password: 'test-database-password', connectionPreference: 'specific_ip_addresses', allowedIps: ['203.0.113.20', ''] },
      })
    ).toEqual({ id: 51, server_id: 15, name: 'acmedb', size: 0, database_type: 'mysql', remote_access: false, message: 'Database has been created successfully.' });
    expect(calls[1]).toMatchObject({ method: 'GET', path: `${SERVER}/databases`, query: { pagination: '1', per_page: '100', search: 'acmedb' } });
    calls.splice(1, 1);
    expect(calls[0].body).toEqual({
      name: 'acmedb',
      username: 'acmeuser',
      password: 'test-database-password',
      connection_preference: 'specific_ip_addresses',
      hostname: ['203.0.113.20'],
    });
    await run({ name: 'delete_database', props: { ...ON_SERVER, databaseId: '51' } });
    await expect(run({ name: 'delete_database', props: ON_SERVER })).rejects.toThrow('Database is required.');
    expect(calls).toHaveLength(2);
  });

  it.each([
    ['is not in the list', { body: { databases: page({ rows: [{ id: 52, name: 'acmedb2' }] }) } }],
    ['cannot be listed', { status: 500, body: { message: 'Something went really wrong!' } }],
  ])('create_database still succeeds with the name and the message when the new database %s', async (_case, list) => {
    stubApi({ [`POST ${SERVER}/databases`]: { body: { message: 'Database has been created successfully.' } }, [`GET ${SERVER}/databases`]: list });
    expect(await run({ name: 'create_database', props: { ...ON_SERVER, name: 'acmedb', username: 'acmeuser', password: 'test-database-password' } })).toEqual({
      name: 'acmedb',
      message: 'Database has been created successfully.',
    });
  });
});

describe('users', () => {
  it('find_system_users and create_system_user never return a password', async () => {
    const calls = stubApi({
      [`GET ${SERVER}/system-users`]: {
        body: { systemUsers: page({ rows: [{ id: 7, username: 'acmeuser', password: 'test-system-password', ssh_access: 1, applications: [{ id: 93, name: 'acme-site' }] }] }) },
      },
      [`POST ${SERVER}/system-users`]: {
        body: { message: 'System user created.', systemUser: { id: 8, server_id: 15, username: 'newuser', password: 'test-system-password', group: 'newuser', public_key: 'test-public-key' } },
      },
    });
    expect(await run({ name: 'find_system_users', props: ON_SERVER })).toEqual([{ id: 7, username: 'acmeuser', ssh_access: 1, applications: '{"id":93,"name":"acme-site"}' }]);
    expect(calls[0].query).toEqual({ pagination: '1', per_page: '100' });
    expect(await run({ name: 'create_system_user', props: { ...ON_SERVER, username: 'newuser', password: 'test-system-password', publicKey: 'test-public-key' } })).toEqual({
      id: 8,
      server_id: 15,
      username: 'newuser',
      group: 'newuser',
      public_key: 'test-public-key',
      message: 'System user created.',
    });
    expect(calls[1].body).toEqual({ username: 'newuser', password: 'test-system-password', password_confirmation: 'test-system-password', public_key: 'test-public-key' });
  });

  it('delete_system_user sends the one chosen ID', async () => {
    const calls = stubApi({ [`POST ${SERVER}/system-users/delete`]: OK });
    await run({ name: 'delete_system_user', props: { ...ON_SERVER, systemUserId: '7' } });
    expect(calls[0].body).toEqual({ ids: [7] });
    await expect(run({ name: 'delete_system_user', props: ON_SERVER })).rejects.toThrow('System User is required.');
    expect(calls).toHaveLength(1);
  });

  it('get_control_panel_user leaves the password and keys out, and says when the server has none', async () => {
    stubApi({
      [`GET ${SERVER}/hosting-user`]: {
        body: {
          hostingUser: { id: 4, server_id: 15, username: 'customer1', password: 'test-panel-password', timezone: 'UTC', remember_token: 'test-remember-value' },
          domain: 'app.serveravatar.cloud',
          key: 'test-panel-key',
        },
      },
    });
    expect(await run({ name: 'get_control_panel_user', props: ON_SERVER })).toEqual({
      id: 4,
      server_id: 15,
      username: 'customer1',
      timezone: 'UTC',
      panel_domain: 'app.serveravatar.cloud',
    });
    stubApi({ [`GET ${SERVER}/hosting-user`]: { body: { hostingUser: null } } });
    await expect(run({ name: 'get_control_panel_user', props: ON_SERVER })).rejects.toThrow('This server has no control panel user.');
  });

  it('create, update and delete the control panel user of the chosen server', async () => {
    const calls = stubApi({
      [`GET ${SERVER}/hosting-user`]: { body: { hostingUser: { id: 4, username: 'customer1' } } },
      [`POST ${SERVER}/hosting-user`]: OK,
      [`PATCH ${SERVER}/hosting-user/4`]: OK,
      [`DELETE ${SERVER}/hosting-user/4`]: OK,
    });
    const login = { username: 'customer1', password: 'test-panel-password' };
    await run({ name: 'create_control_panel_user', props: { ...ON_SERVER, ...login, allowedApplications: 10, allowedDatabases: 5 } });
    expect(calls[0].body).toEqual({ ...login, allowed_applications: 10, allowed_databases: 5 });
    expect(await run({ name: 'update_control_panel_user', props: { ...ON_SERVER, ...login } })).toEqual({ message: 'Done.' });
    expect(calls[2]).toMatchObject({ method: 'PATCH', path: `${SERVER}/hosting-user/4`, body: login });
    await run({ name: 'delete_control_panel_user', props: ON_SERVER });
    expect(calls[4]).toMatchObject({ method: 'DELETE', path: `${SERVER}/hosting-user/4` });
  });
});

describe('backups', () => {
  it('find_backups follows a paginator that is the whole body', async () => {
    const calls = stubApi({
      [`GET ${ORG}/backups`]: (request) =>
        request.query['page'] === '2' ? { body: page({ rows: [{ id: 13 }], current: 2, last: 2 }) } : { body: page({ rows: [{ id: 14 }], last: 2 }) },
    });
    expect(await run({ name: 'find_backups', props: ON_ORG })).toEqual([{ id: 14 }, { id: 13 }]);
    expect(calls.map((request) => request.query)).toEqual([{ per_page: '100' }, { per_page: '100', page: '2' }]);
  });

  it('find_backups reads the list, restore_backup and get_backup_download_link act on the chosen backup', async () => {
    const calls = stubApi({
      [`GET ${ORG}/backups`]: {
        body: page({ rows: [{ id: 14, status: 'Completed', provider: 'gdrive', totalSize: 73.94, application: { id: 92, name: 'acme-site' }, backup_configuration: { id: 13, name: null } }] }),
      },
      [`GET ${ORG}/backups/14/restore`]: { body: { message: 'Backup restore started.' } },
      [`GET ${ORG}/backups/14/database/download`]: { body: { temporaryUrl: 'https://storage.example.com/backup.sql.gz' } },
    });
    expect(await run({ name: 'find_backups', props: ON_ORG })).toEqual([
      { id: 14, status: 'Completed', provider: 'gdrive', total_size: 73.94, application_id: 92, application_name: 'acme-site', backup_configuration_id: 13, backup_configuration_name: null },
    ]);
    expect(await run({ name: 'restore_backup', props: { ...ON_ORG, backupId: '14' } })).toEqual({ message: 'Backup restore started.' });
    expect(await run({ name: 'get_backup_download_link', props: { ...ON_ORG, backupId: '14', part: 'database' } })).toEqual({
      temporary_url: 'https://storage.example.com/backup.sql.gz',
    });
    await expect(run({ name: 'restore_backup', props: ON_ORG })).rejects.toThrow('Backup is required.');
    expect(calls).toHaveLength(3);
  });

  it('create_backup starts one backup now', async () => {
    const calls = stubApi({ [`POST ${SERVER}/backups`]: { body: { message: 'Backup started.' } } });
    expect(
      await run({ name: 'create_backup', props: { ...ON_APP, type: 'application', databaseId: '51', provider: 'gdrive', storageProviderId: '1', name: 'before-update' } })
    ).toEqual({ message: 'Backup started.' });
    expect(calls[0].body).toEqual({
      provider: 'gdrive',
      cloud_storage_provider_id: 1,
      automatic_backup: false,
      type: 'application',
      application_id: 93,
      database_id: 51,
      name: 'before-update',
      application_extension: '.tar.gz',
      database_extension: '.sql.gz',
    });
  });

  it('create_backup sets up a schedule only when asked, and needs the schedule', async () => {
    const calls = stubApi({ [`POST ${SERVER}/backups`]: OK });
    const scheduled = { ...ON_APP, type: 'database', databaseId: '51', provider: 'serveravatar', storageProviderId: '1', retentionPeriod: '3 Months', automaticBackup: true, name: 'ignored' };
    await run({ name: 'create_backup', props: { ...scheduled, schedule: 'Every Day', startBackup: '2027-01-31 17:45' } });
    expect(calls[0].body).toEqual({
      provider: 'serveravatar',
      cloud_storage_provider_id: 1,
      automatic_backup: true,
      type: 'database',
      application_id: 93,
      database_id: 51,
      retention_period: '3 Months',
      database_extension: '.sql.gz',
      schedule: 'Every Day',
      start_backup_from_now: false,
      start_backup: '2027-01-31 17:45',
    });
    await expect(run({ name: 'create_backup', props: scheduled })).rejects.toThrow('Schedule is required when Repeat on a Schedule is on.');
    expect(calls).toHaveLength(1);
  });
});

describe('cron jobs', () => {
  it('find_cron_jobs lists and create_cron_job sends a preset schedule with the username of the system user', async () => {
    const cronjob = { id: 21, server_id: 15, name: 'wpcron', schedule: '*/5 * * * *', enabled: 1, system_user: 'acmeuser' };
    const calls = stubApi({
      [`GET ${SERVER}/cronjobs`]: { body: { cronjobs: page({ rows: [cronjob] }) } },
      [`POST ${SERVER}/cronjobs`]: { body: { cronjob, message: 'Cronjob created.' } },
    });
    expect(await run({ name: 'find_cron_jobs', props: ON_SERVER })).toEqual([cronjob]);
    expect(calls[0].query).toEqual({ pagination: '1', per_page: '100' });
    expect(
      await run({ name: 'create_cron_job', props: { ...ON_SERVER, name: 'wpcron', command: 'php wp-cron.php', schedule: 'every5Minutes', systemUser: 'acmeuser', minute: '7' } })
    ).toEqual({ ...cronjob, message: 'Cronjob created.' });
    expect(calls[1].body).toEqual({ name: 'wpcron', command: 'php wp-cron.php', schedule: 'every5Minutes', system_user: 'acmeuser' });
  });

  it('create_cron_job sends the custom fields only for a custom schedule', async () => {
    const calls = stubApi({ [`POST ${SERVER}/cronjobs`]: OK });
    await run({
      name: 'create_cron_job',
      props: { ...ON_SERVER, name: 'nightly', command: 'php artisan report', schedule: 'custom', systemUser: 'acmeuser', minute: '0', hour: '3', dayOfMonth: '*', month: '*', dayOfWeek: '1' },
    });
    expect(calls[0].body).toEqual({
      name: 'nightly',
      command: 'php artisan report',
      schedule: 'custom',
      system_user: 'acmeuser',
      minute: 0,
      hour: 3,
      day_of_month: '*',
      month: '*',
      day_of_week: 1,
    });
  });

  it('enable_disable_cron_job toggles only when needed and delete_cron_job deletes the chosen one', async () => {
    const calls = stubApi({
      [`GET ${SERVER}/cronjobs/21`]: { body: { cronjob: { id: 21, name: 'wpcron', enabled: 0 } } },
      [`GET ${SERVER}/cronjobs/21/toggle`]: { body: { cronjobs: { id: 21, enabled: 1 }, message: 'Cronjob enabled successfully.' } },
      [`DELETE ${SERVER}/cronjobs/21`]: OK,
    });
    const props = { ...ON_SERVER, cronJobId: '21' };
    expect(await run({ name: 'enable_disable_cron_job', props: { ...props, state: 'enable' } })).toEqual({
      id: 21,
      name: 'wpcron',
      enabled: true,
      changed: true,
      message: 'Cronjob enabled successfully.',
    });
    expect(await run({ name: 'enable_disable_cron_job', props: { ...props, state: 'disable' } })).toMatchObject({ changed: false, message: 'The cron job was already disabled.' });
    expect(calls).toHaveLength(3);
    await run({ name: 'delete_cron_job', props });
    expect(calls[3]).toMatchObject({ method: 'DELETE', path: `${SERVER}/cronjobs/21` });
  });
});

describe('WordPress', () => {
  it('create_wordpress_login_link asks for a link for the chosen administrator', async () => {
    const calls = stubApi({
      [`GET ${APP}/wordpress/admins/jane%20doe/create-magic-link`]: { body: { message: 'Magic link created.', data: { magic_login_link: 'https://example.com/?login=test-link' } } },
    });
    expect(await run({ name: 'create_wordpress_login_link', props: { ...ON_APP, adminUsername: 'jane doe' } })).toEqual({
      magic_login_link: 'https://example.com/?login=test-link',
      message: 'Magic link created.',
    });
    await expect(run({ name: 'create_wordpress_login_link', props: ON_APP })).rejects.toThrow('WordPress Administrator is required.');
    expect(calls).toHaveLength(1);
  });

  it('get_wordpress_summary, update_wordpress and clear_wordpress_cache use the WordPress Toolkit', async () => {
    const done = { body: { response: { message: 'Updated.', status: true } } };
    const toolkit = `${APP}/wordpress-toolkit`;
    const calls = stubApi({
      [`GET ${toolkit}/summary`]: {
        body: { response: { status: true, summary: { core: { version: '6.7', update_available: true, update_version: '6.8' }, maintenance: false, db: { update_available: false }, xmlrpc: { enabled: true } } } },
      },
      [`PATCH ${toolkit}/core-update`]: done,
      [`PATCH ${toolkit}/plugins/update-all`]: done,
      [`PATCH ${toolkit}/themes/update-all`]: done,
      [`PATCH ${toolkit}/database/update`]: done,
      [`PATCH ${toolkit}/cache/flush`]: done,
    });
    expect(await run({ name: 'get_wordpress_summary', props: ON_APP })).toEqual({
      core_version: '6.7',
      core_update_available: true,
      core_update_version: '6.8',
      maintenance: false,
      db_update_available: false,
      xmlrpc_enabled: true,
    });
    for (const what of ['core', 'plugins', 'themes', 'database']) {
      expect(await run({ name: 'update_wordpress', props: { ...ON_APP, what } })).toEqual({ message: 'Updated.', status: true });
    }
    await run({ name: 'clear_wordpress_cache', props: ON_APP });
    expect(calls.slice(1).map((request) => [request.path.replace(`${toolkit}/`, ''), request.body])).toEqual([
      ['core-update', undefined],
      ['plugins/update-all', undefined],
      ['themes/update-all', undefined],
      ['database/update', { dry_run: 'false' }],
      ['cache/flush', undefined],
    ]);
    await expect(run({ name: 'update_wordpress', props: { ...ON_APP, what: 'everything' } })).rejects.toThrow('What to Update must be');
  });
});

describe('staging and cloning', () => {
  it('create, sync and delete the staging site of the chosen application', async () => {
    const calls = stubApi({
      [`POST ${APP}/staging-area`]: { body: { message: 'Staging site process started.' } },
      [`GET ${APP}/sync`]: { body: { message: 'Sync staging to production started.' } },
      [`DELETE ${APP}/remove-staging-area`]: OK,
    });
    expect(
      await run({
        name: 'create_staging_site',
        props: { ...ON_APP, stagingName: 'acme-staging', targetServerId: '16', databaseId: '51', temporaryDomain: true, domain: 'acme-staging', wordpressUrlType: 'https' },
      })
    ).toEqual({ message: 'Staging site process started.' });
    expect(calls[0].body).toEqual({
      staging_area_name: 'acme-staging',
      migration_server_id: 16,
      database_id: 51,
      temp_domain: true,
      temp_sub_domain_name: 'acme-staging',
      wordpressUrlType: true,
    });
    expect(await run({ name: 'sync_staging_site', props: ON_APP })).toEqual({ message: 'Sync staging to production started.' });
    await run({ name: 'delete_staging_site', props: ON_APP });
    expect(calls[2]).toMatchObject({ method: 'DELETE', path: `${APP}/remove-staging-area` });
  });

  it('clone_application sends the copy with a new or an existing system user', async () => {
    const calls = stubApi({ [`POST ${SERVER}/site-migrations`]: { body: { message: 'Site clone process started.' } } });
    const clone = { ...ON_APP, targetServerId: '16', type: 'application', newApplicationName: 'acme-copy', databaseId: '51', newDatabaseName: 'acmecopy' };
    const body = { site_type: 'clone', migration_server_id: 16, type: 'application', application_id: 93, application_name: 'acme-copy', database_id: 51, database_name: 'acmecopy' };
    expect(await run({ name: 'clone_application', props: { ...clone, newSystemUsername: 'copyuser', newSystemUserPassword: 'test-system-password', wordpressUrlType: 'http' } })).toEqual({
      message: 'Site clone process started.',
    });
    await run({ name: 'clone_application', props: clone });
    expect(calls.map((request) => request.body)).toEqual([
      { ...body, systemUser: 'new', systemUserInfo: { username: 'copyuser', password: 'test-system-password' }, wordpressUrlType: false },
      { ...body, systemUser: 'existing' },
    ]);
    await expect(run({ name: 'clone_application', props: { ...clone, newSystemUsername: 'copyuser' } })).rejects.toThrow(
      'A new system user needs both a username and a password.'
    );
    expect(calls).toHaveLength(2);
  });
});

describe('git, PHP and basic authentication', () => {
  const PHP = {
    id: 93,
    name: 'acme-site',
    php_version: '8.2',
    pm_type: 'ondemand',
    pm_max_children: 20,
    pm_start_servers: null,
    pm_min_spare_servers: null,
    pm_max_spare_servers: null,
    pm_process_idle_timeout: 30,
    pm_max_requests: 500,
    pm_max_spawn_rate: null,
    max_execution_time: 60,
    max_input_time: 60,
    max_input_vars: 1600,
    memory_limit: '256M',
    post_max_size: '128M',
    upload_max_filesize: '128M',
    disabled_functions: 'exec,system',
    open_basedir: null,
    auto_prepend_file: null,
    php_timezone: null,
    object_cache_pro_license_key: 'test-licence-key',
  };
  const BASIC = `${APP}/basic-authentication`;
  const LOGIN = { username: 'visitor', password: 'test-site-password' };

  it('deploy_git_changes posts to the pull endpoint of the chosen application without a body', async () => {
    const calls = stubApi({ [`POST ${APP}/git/pull`]: { body: { message: 'Git pull started.' } } });
    expect(await run({ name: 'deploy_git_changes', props: ON_APP })).toEqual({ message: 'Git pull started.' });
    expect(calls[0]).toMatchObject({ method: 'POST', path: `${APP}/git/pull`, body: undefined });
    await expect(run({ name: 'deploy_git_changes', props: ON_SERVER })).rejects.toThrow('Application is required.');
    expect(calls).toHaveLength(1);
  });

  it.each([
    [{ status: 404, body: { message: 'Git deployment not found!' } }, 'ServerAvatar could not do that: Git deployment not found!'],
    [{ status: 500, body: { message: 'Please wait another git deployment process already running!' } }, 'Please wait another git deployment process already running!'],
  ])('deploy_git_changes passes on %j', async (reply, message) => {
    stubApi({ [`POST ${APP}/git/pull`]: reply });
    await expect(run({ name: 'deploy_git_changes', props: ON_APP })).rejects.toThrow(message);
  });

  it('update_php_settings sends the current settings with only the filled fields changed, and needs one filled field', async () => {
    const calls = stubApi({
      [`GET ${APP}`]: { body: { application: PHP } },
      [`PATCH ${APP}/php-settings`]: { body: { application: { ...PHP, memory_limit: '512M' }, message: 'New PHP configuration has been applied successfully!' } },
    });
    const result = await run({ name: 'update_php_settings', props: { ...ON_APP, memoryLimit: '512M', maxExecutionTime: 120 } });
    expect(calls[1].body).toEqual({
      php_version: '8.2',
      open_basedir: null,
      disabled_functions: 'exec,system',
      max_execution_time: 120,
      max_input_time: 60,
      max_input_vars: 1600,
      memory_limit: '512M',
      post_max_size: '128M',
      upload_max_filesize: '128M',
      auto_prepend_file: null,
      php_timezone: null,
      pm_type: 'ondemand',
      pm_max_children: 20,
      pm_max_requests: 500,
      pm_process_idle_timeout: 30,
    });
    expect(result).toMatchObject({ id: 93, memory_limit: '512M', message: 'New PHP configuration has been applied successfully!' });
    expect(result).not.toHaveProperty('object_cache_pro_license_key');
    await expect(run({ name: 'update_php_settings', props: { ...ON_APP, memoryLimit: ' ' } })).rejects.toThrow('Fill in at least one PHP setting to change.');
    expect(calls).toHaveLength(2);
  });

  it('update_php_settings sends only the process manager fields its type needs', async () => {
    const calls = stubApi({ [`GET ${APP}`]: { body: { application: PHP } }, [`PATCH ${APP}/php-settings`]: OK });
    const pm = (body: unknown) => (typeof body === 'object' && body !== null ? Object.fromEntries(Object.entries(body).filter(([key]) => key.startsWith('pm_') || key === 'php_version')) : body);
    const dynamic = { pmType: 'dynamic', pmStartServers: 2, pmMinSpareServers: 1, pmMaxSpareServers: 3, pmMaxSpawnRate: 32, pmProcessIdleTimeout: 10 };
    await run({ name: 'update_php_settings', props: { ...ON_APP, ...dynamic } });
    await run({ name: 'update_php_settings', props: { ...ON_APP, ...dynamic, phpVersion: '7.4' } });
    await run({ name: 'update_php_settings', props: { ...ON_APP, pmType: 'static', pmMaxChildren: 8 } });
    const base = { php_version: '8.2', pm_type: 'dynamic', pm_max_children: 20, pm_max_requests: 500, pm_start_servers: 2, pm_min_spare_servers: 1, pm_max_spare_servers: 3 };
    expect([calls[1], calls[3], calls[5]].map((request) => pm(request.body))).toEqual([
      { ...base, pm_max_spawn_rate: 32 },
      { ...base, php_version: '7.4' },
      { php_version: '8.2', pm_type: 'static', pm_max_children: 8 },
    ]);
  });

  it('set_basic_authentication enables with the login, skips a login that is already set, and never returns the password', async () => {
    let basicAuth: unknown = null;
    const calls = stubApi({
      [`GET ${BASIC}`]: () => ({ body: { basicAuth } }),
      [`POST ${BASIC}`]: { body: { message: 'Basic authentication created successfully!', basicAuthentication: { id: 1, ...LOGIN, enabled: true } } },
    });
    const first = await run({ name: 'set_basic_authentication', props: { ...ON_APP, state: 'enable', ...LOGIN } });
    expect(first).toEqual({ enabled: true, changed: true, username: 'visitor', message: 'Basic authentication created successfully!' });
    expect(calls[1]).toMatchObject({ method: 'POST', path: BASIC, body: LOGIN });

    basicAuth = { id: 1, ...LOGIN, enabled: true };
    const second = await run({ name: 'set_basic_authentication', props: { ...ON_APP, state: 'enable', ...LOGIN } });
    expect(second).toMatchObject({ enabled: true, changed: false });
    expect(calls).toHaveLength(3);
    expect(await run({ name: 'set_basic_authentication', props: { ...ON_APP, state: 'enable', username: 'visitor', password: 'test-new-password' } })).toMatchObject({ changed: true });
    expect(calls[4].body).toEqual({ username: 'visitor', password: 'test-new-password' });
    expect(JSON.stringify([first, second])).not.toContain('test-site-password');
  });

  it('set_basic_authentication disables the one that is on, and has nothing to do when none is on', async () => {
    let basicAuth: unknown = { id: 1, ...LOGIN, enabled: true };
    const calls = stubApi({ [`GET ${BASIC}`]: () => ({ body: { basicAuth } }), [`PATCH ${BASIC}/1`]: { body: { message: 'Basic authentication disabled successfully!' } } });
    const disabled = await run({ name: 'set_basic_authentication', props: { ...ON_APP, state: 'disable' } });
    expect(disabled).toEqual({ enabled: false, changed: true, username: 'visitor', message: 'Basic authentication disabled successfully!' });
    expect(calls[1]).toMatchObject({ method: 'PATCH', path: `${BASIC}/1`, body: undefined });

    basicAuth = { id: 1, ...LOGIN, enabled: false };
    expect(await run({ name: 'set_basic_authentication', props: { ...ON_APP, state: 'disable' } })).toEqual({
      enabled: false,
      changed: false,
      username: 'visitor',
      message: 'Basic authentication was already off.',
    });
    basicAuth = null;
    expect(await run({ name: 'set_basic_authentication', props: { ...ON_APP, state: 'disable' } })).toMatchObject({ changed: false, username: null });
    expect(calls.filter((request) => request.method === 'PATCH')).toHaveLength(1);
  });

  it('set_basic_authentication needs a state, and a username and password to enable, before it calls ServerAvatar', async () => {
    const calls = stubApi({});
    await expect(run({ name: 'set_basic_authentication', props: ON_APP })).rejects.toThrow('Enable or Disable is required.');
    await expect(run({ name: 'set_basic_authentication', props: { ...ON_APP, state: 'enable', username: 'visitor' } })).rejects.toThrow('Password is required.');
    await expect(run({ name: 'set_basic_authentication', props: { ...ON_APP, state: 'enable', password: 'test-site-password' } })).rejects.toThrow('Username is required.');
    expect(calls).toHaveLength(0);
    expect(serveravatar.actions()['set_basic_authentication']?.props['state']).toMatchObject({ required: true, defaultValue: undefined });
  });
});

describe('database users, Fail2ban and firewall', () => {
  const USERS = `${SERVER}/databases/51/database-users`;
  const USER = { ...ON_SERVER, databaseId: '51', username: 'reporter', password: 'test-db-password' };

  it('create_database_user sends the user and who can connect, and returns the username without the password', async () => {
    const calls = stubApi({ [`POST ${USERS}`]: { body: { message: 'Database user has been created successfully!' } } });
    const result = await run({ name: 'create_database_user', props: { ...USER, connectionPreference: 'specific_ip_addresses', allowedIps: ['203.0.113.20'] } });
    expect(calls[0].body).toEqual({ username: 'reporter', password: 'test-db-password', connection_preference: 'specific_ip_addresses', hostname: ['203.0.113.20'] });
    expect(result).toEqual({ username: 'reporter', message: 'Database user has been created successfully!' });
    await run({ name: 'create_database_user', props: USER });
    expect(calls[1].body).toEqual({ username: 'reporter', password: 'test-db-password' });
    await expect(run({ name: 'create_database_user', props: { ...USER, databaseId: undefined } })).rejects.toThrow('Database is required.');
    expect(calls).toHaveLength(2);
  });

  it('create_database_user reports a 302 answer as its message instead of following it', async () => {
    const calls = stubApi({ [`POST ${USERS}`]: { status: 302, body: { message: 'Duplicate username detected!' } } });
    const failure = run({ name: 'create_database_user', props: USER });
    await expect(failure).rejects.toThrow('ServerAvatar could not do that: Duplicate username detected!');
    await expect(failure).rejects.not.toThrow('test-db-password');
    expect(calls[0].redirect).toBe('manual');
  });

  it('unban_ip looks up the Fail2ban ID of the server and unbans the address', async () => {
    const calls = stubApi({
      [`GET ${SERVER}/fail2ban`]: { body: { setting: { id: 22, ban_time: '10m', find_time: '10m', max_retry: 5 } } },
      [`POST ${SERVER}/fail2ban/22/unban-ip`]: { body: { message: 'Ip unban successfully!' } },
    });
    expect(await run({ name: 'unban_ip', props: { ...ON_SERVER, ip: ' 203.0.113.10 ' } })).toEqual({ ip: '203.0.113.10', message: 'Ip unban successfully!' });
    expect(calls[1].body).toEqual({ ip: '203.0.113.10' });
    await run({ name: 'unban_ip', props: { ...ON_SERVER, ip: '2001:db8::1' } });
    expect(calls[3].body).toEqual({ ip: '2001:db8::1' });
  });

  it('unban_ip refuses a bad address before any request, and says when Fail2ban is off', async () => {
    const calls = stubApi({ [`GET ${SERVER}/fail2ban`]: { body: { setting: null } } });
    await expect(run({ name: 'unban_ip', props: { ...ON_SERVER, ip: '999.1.1.1' } })).rejects.toThrow('IP Address must be a valid IPv4 or IPv6 address');
    await expect(run({ name: 'unban_ip', props: ON_SERVER })).rejects.toThrow('IP Address is required.');
    expect(calls).toHaveLength(0);
    await expect(run({ name: 'unban_ip', props: { ...ON_SERVER, ip: '203.0.113.10' } })).rejects.toThrow('Fail2ban is not turned on for this server.');
    expect(calls).toHaveLength(1);
  });

  it('add_firewall_rule sends the port, the traffic and the protocol', async () => {
    const calls = stubApi({
      [`POST ${SERVER}/firewall-rules`]: {
        body: { firewallRule: { id: 166, server_id: 15, start_port: 45, end_port: 450, protocol: 'udp', traffic: 1 }, message: 'Rule has been successfully added to firewall!' },
      },
    });
    expect(
      await run({ name: 'add_firewall_rule', props: { ...ON_SERVER, startPort: 45, endPort: 450, traffic: 'allow', protocol: 'udp', ip: '203.0.113.20', description: 'Allow the game server' } })
    ).toEqual({ id: 166, server_id: 15, start_port: 45, end_port: 450, protocol: 'udp', traffic: 1, message: 'Rule has been successfully added to firewall!' });
    await run({ name: 'add_firewall_rule', props: { ...ON_SERVER, startPort: 8080, traffic: 'deny' } });
    expect(calls.map((request) => request.body)).toEqual([
      { start_port: 45, end_port: 450, traffic: 'allow', protocol: 'udp', ip: '203.0.113.20', description: 'Allow the game server' },
      { start_port: 8080, traffic: 'deny', protocol: 'tcp' },
    ]);
    expect(serveravatar.actions()['add_firewall_rule']?.props['traffic']).toMatchObject({ required: true, defaultValue: undefined });
  });

  it('add_firewall_rule refuses bad values before any request and passes on why ServerAvatar refused', async () => {
    const calls = stubApi({ [`POST ${SERVER}/firewall-rules`]: { status: 500, body: { message: 'Firewall not enabled!' } } });
    const rule = { ...ON_SERVER, startPort: 22, traffic: 'allow' };
    await expect(run({ name: 'add_firewall_rule', props: { ...rule, startPort: 0 } })).rejects.toThrow('Port must be a whole number from 1 to 65534.');
    await expect(run({ name: 'add_firewall_rule', props: { ...rule, endPort: 70000 } })).rejects.toThrow('End Port must be a whole number from 1 to 65534.');
    await expect(run({ name: 'add_firewall_rule', props: { ...rule, ip: '2001:db8::1' } })).rejects.toThrow('IP Address must be a valid IPv4 address');
    await expect(run({ name: 'add_firewall_rule', props: { ...rule, traffic: undefined } })).rejects.toThrow('Traffic is required.');
    expect(calls).toHaveLength(0);
    await expect(run({ name: 'add_firewall_rule', props: rule })).rejects.toThrow('ServerAvatar could not do that: Firewall not enabled!');
  });
});

describe('WordPress database and plugins', () => {
  const TOOLKIT = `${APP}/wordpress-toolkit`;
  const SWAP = { ...ON_APP, search: 'https://old.example.com', replace: 'https://new.example.com' };

  it('wordpress_search_replace previews unless Preview Only is turned off, and lists only what changes', async () => {
    const calls = stubApi({
      [`PATCH ${TOOLKIT}/search-replace`]: {
        body: {
          response: {
            message: 'Search and replace dry run completed, no changes applied',
            results: [
              { table: 'wp_commentmeta', column: 'meta_key', replacements: 0, type: 'SQL' },
              { table: 'wp_options', column: 'option_value', replacements: 2, type: 'PHP' },
              { table: 'wp_posts', column: 'post_content', replacements: 12, type: 'SQL' },
            ],
            status: 'success',
            summary: 'Success: 14 replacements to be made.',
          },
        },
      },
    });
    expect(await run({ name: 'wordpress_search_replace', props: SWAP })).toEqual({
      preview_only: true,
      status: 'success',
      message: 'Search and replace dry run completed, no changes applied',
      summary: 'Success: 14 replacements to be made.',
      changes: 'wp_options.option_value: 2, wp_posts.post_content: 12',
    });
    await run({ name: 'wordpress_search_replace', props: { ...SWAP, previewOnly: true } });
    expect(await run({ name: 'wordpress_search_replace', props: { ...SWAP, search: ' old ', previewOnly: false } })).toMatchObject({ preview_only: false });
    expect(calls.map((request) => request.body)).toEqual([
      { search: 'https://old.example.com', replace: 'https://new.example.com', dry_run: 'true' },
      { search: 'https://old.example.com', replace: 'https://new.example.com', dry_run: 'true' },
      { search: ' old ', replace: 'https://new.example.com', dry_run: 'false' },
    ]);
    expect(serveravatar.actions()['wordpress_search_replace']?.props['previewOnly']).toMatchObject({ defaultValue: true });
  });

  it('wordpress_search_replace refuses an empty search or replacement before any request', async () => {
    const calls = stubApi({ [`PATCH ${TOOLKIT}/search-replace`]: { status: 500, body: { message: 'Please purchase the WordPress toolkit add-on to use this feature.' } } });
    await expect(run({ name: 'wordpress_search_replace', props: { ...SWAP, search: '   ', previewOnly: false } })).rejects.toThrow('Search For is required.');
    await expect(run({ name: 'wordpress_search_replace', props: { ...SWAP, replace: undefined } })).rejects.toThrow('Replace With is required.');
    expect(calls).toHaveLength(0);
    await expect(run({ name: 'wordpress_search_replace', props: SWAP })).rejects.toThrow(
      'ServerAvatar could not do that: Please purchase the WordPress toolkit add-on to use this feature.'
    );
  });

  it('set_wordpress_plugin_state sends the plugin slug and the chosen action', async () => {
    const calls = stubApi({ [`PATCH ${TOOLKIT}/plugins/toggle`]: { body: { response: { message: "Plugin 'redis-cache' deactivated successfully", status: 'success' } } } });
    expect(await run({ name: 'set_wordpress_plugin_state', props: { ...ON_APP, plugin: 'redis-cache', state: 'deactivate' } })).toEqual({
      message: "Plugin 'redis-cache' deactivated successfully",
      status: 'success',
    });
    expect(calls[0].body).toEqual({ plugin: 'redis-cache', action: 'deactivate' });
    await expect(run({ name: 'set_wordpress_plugin_state', props: { ...ON_APP, plugin: 'redis-cache' } })).rejects.toThrow('Activate or Deactivate is required.');
    await expect(run({ name: 'set_wordpress_plugin_state', props: { ...ON_APP, plugin: 'redis-cache', state: 'toggle' } })).rejects.toThrow('Activate or Deactivate must be');
    await expect(run({ name: 'set_wordpress_plugin_state', props: { ...ON_APP, state: 'activate' } })).rejects.toThrow('Plugin is required.');
    expect(calls).toHaveLength(1);
  });

  it('set_wordpress_plugin_state lists the installed plugins by title and status', async () => {
    stubApi({
      [`GET ${TOOLKIT}/plugins/list`]: {
        body: {
          message: 'WordPress plugins list fetched successfully.',
          plugins: [{ name: 'redis-cache', title: 'Redis Object Cache', status: 'active', update: false, version: '2.8.0' }, { name: 'akismet', status: 'inactive' }],
          status: 'success',
        },
      },
    });
    expect(await options({ action: 'set_wordpress_plugin_state', prop: 'plugin', values: ON_APP })).toEqual({
      disabled: false,
      options: [
        { label: 'Redis Object Cache (active)', value: 'redis-cache' },
        { label: 'akismet (inactive)', value: 'akismet' },
      ],
    });
    expect(serveravatar.actions()['set_wordpress_plugin_state']?.props['plugin']).toMatchObject({ description: expect.stringContaining('plugin slug') });
  });
});

describe('errors from ServerAvatar', () => {
  it.each([
    [{ status: 401, body: { message: 'Unauthenticated.' } }, 'ServerAvatar did not accept the API token. Open your Account page in ServerAvatar'],
    [{ status: 403, body: { message: 'Permission denied' } }, 'ServerAvatar could not do that: Permission denied. Check that the API token and your role in the organization allow this.'],
    [{ status: 403, body: undefined }, 'ServerAvatar refused the request.'],
    [{ status: 404, body: { message: 'Server not found!' } }, 'ServerAvatar could not do that: Server not found! Check that it still exists and belongs to the chosen organization and server.'],
    [
      { status: 422, body: { message: 'The given data was invalid.', errors: { username: ['The username must be at least 5 characters.'], password: ['The password must be at least 8 characters.'] } } },
      'ServerAvatar could not do that: The username must be at least 5 characters. The password must be at least 8 characters.',
    ],
    [{ status: 429, body: { message: 'Too Many Attempts.' } }, 'ServerAvatar rate limit reached (120 to 210 requests a minute, by plan). Try again in a minute.'],
    [{ status: 500, body: { message: 'System user already exists on this server' } }, 'ServerAvatar could not do that: System user already exists on this server.'],
    [{ status: 502, body: undefined }, 'ServerAvatar answered with HTTP 502.'],
  ])('explains %j', async (reply, message) => {
    stubApi({ [`POST ${SERVER}/system-users`]: reply });
    const failure = run({ name: 'create_system_user', props: { ...ON_SERVER, username: 'user', password: 'test-system-password' } });
    await expect(failure).rejects.toThrow(message);
    await expect(failure).rejects.not.toThrow(TOKEN);
    await expect(failure).rejects.not.toThrow('test-system-password');
  });
});

describe('dropdowns', () => {
  it('lists organizations, then the servers of the chosen organization', async () => {
    const calls = stubApi({
      'GET /organizations': { body: { organizations: [{ id: 5, name: 'Acme', members: [{ id: 1 }] }, { id: 6 }] } },
      [`GET ${ORG}/servers`]: { body: { servers: page({ rows: [{ id: 15, name: 'acme-server', ip: '203.0.113.10' }] }) } },
    });
    expect(await options({ action: 'find_servers', prop: 'organizationId' })).toEqual({
      disabled: false,
      options: [
        { label: 'Acme', value: '5' },
        { label: '6', value: '6' },
      ],
    });
    expect(await options({ action: 'get_server', prop: 'serverId', values: ON_ORG })).toEqual({
      disabled: false,
      options: [{ label: 'acme-server (203.0.113.10)', value: '15' }],
    });
    expect(calls[1].query).toEqual({ pagination: '1', per_page: '100' });
    expect(serveravatar.actions()['get_server']?.props['serverId']).toMatchObject({ description: expect.stringContaining('map an ID from an earlier step') });
  });

  it('lists applications, domains, backups and storage accounts with labels a person can pick from', async () => {
    stubApi({
      [`GET ${SERVER}/applications`]: { body: { applications: page({ rows: [{ id: 93, name: 'acme-site', primary_domain: 'example.com' }] }) } },
      [`GET ${APP}/application-domains`]: { body: { applicationDomains: page({ rows: [{ id: 32, domain: 'shop.example.com' }] }) } },
      [`GET ${ORG}/backups`]: { body: page({ rows: [{ id: 14, status: 'Completed', created_at: '2026-11-11 11:12:22', application: { id: 92, name: 'acme-site' } }] }) },
      [`GET ${ORG}/cloud-storage-providers`]: { body: page({ rows: [{ id: 1, name: 'Team Drive', provider: 'gdrive', email: 'jane@example.com' }] }) },
    });
    expect(await options({ action: 'get_application', prop: 'applicationId', values: ON_SERVER })).toMatchObject({ options: [{ label: 'acme-site (example.com)', value: '93' }] });
    expect(await options({ action: 'remove_application_domain', prop: 'domainId', values: ON_APP })).toMatchObject({ options: [{ label: 'shop.example.com', value: '32' }] });
    expect(await options({ action: 'restore_backup', prop: 'backupId', values: ON_ORG })).toMatchObject({
      options: [{ label: 'acme-site · 2026-11-11 11:12:22 · Completed', value: '14' }],
    });
    expect(await options({ action: 'create_backup', prop: 'storageProviderId', values: ON_ORG })).toMatchObject({ options: [{ label: 'Team Drive (gdrive)', value: '1' }] });
  });

  it('uses the value ServerAvatar expects where that is not an ID', async () => {
    stubApi({
      [`GET ${APP}/wordpress/admins`]: { body: { message: 'ok', data: { users: [{ id: 1, name: 'Jane Doe', email: 'jane@example.com', username: 'jane' }] } } },
      [`GET ${SERVER}/system-users`]: { body: { systemUsers: page({ rows: [{ id: 7, username: 'acmeuser', password: 'test-system-password' }] }) } },
      'GET /timezone': { body: { 'Asia/Kolkata': '(UTC+05:30) Asia/Kolkata' } },
      'GET /wp/languages': { body: { languages: [{ language: 'af', english_name: 'Afrikaans', native_name: 'Afrikaans' }, { language: 'de_DE', english_name: 'German', native_name: 'Deutsch' }] } },
    });
    expect(await options({ action: 'create_wordpress_login_link', prop: 'adminUsername', values: ON_APP })).toMatchObject({
      options: [{ label: 'Jane Doe (jane@example.com)', value: 'jane' }],
    });
    expect(await options({ action: 'create_cron_job', prop: 'systemUser', values: ON_SERVER })).toMatchObject({ options: [{ label: 'acmeuser', value: 'acmeuser' }] });
    expect(await options({ action: 'delete_system_user', prop: 'systemUserId', values: ON_SERVER })).toMatchObject({ options: [{ label: 'acmeuser', value: '7' }] });
    expect(await options({ action: 'create_wordpress_site', prop: 'timezone' })).toMatchObject({ options: [{ label: '(UTC+05:30) Asia/Kolkata', value: 'Asia/Kolkata' }] });
    expect(await options({ action: 'create_wordpress_site', prop: 'siteLanguage' })).toMatchObject({
      options: [
        { label: 'Afrikaans', value: 'Afrikaans' },
        { label: 'German (Deutsch)', value: 'German' },
      ],
    });
  });

  it('says what is missing instead of failing', async () => {
    const servers = loader({ action: 'get_server', prop: 'serverId' });
    expect(await call({ fn: servers, ctx: {} })).toEqual({ options: [], disabled: true, placeholder: 'Please connect your account first' });
    expect(await options({ action: 'get_server', prop: 'serverId' })).toEqual({ options: [], disabled: true, placeholder: 'Please select an organization first' });
    expect(await options({ action: 'get_application', prop: 'applicationId', values: ON_ORG })).toMatchObject({ disabled: true, placeholder: 'Please select a server first' });
    expect(await options({ action: 'remove_application_domain', prop: 'domainId', values: ON_SERVER })).toMatchObject({
      disabled: true,
      placeholder: 'Please select an application first',
    });

    stubApi({ [`GET ${ORG}/servers`]: { body: { servers: page({ rows: [] }) } } });
    expect(await options({ action: 'get_server', prop: 'serverId', values: ON_ORG })).toEqual({
      options: [],
      disabled: false,
      placeholder: 'No servers found in this organization.',
    });

    stubApi({ [`GET ${ORG}/servers`]: { status: 401, body: { message: 'Unauthenticated.' } } });
    expect(await options({ action: 'get_server', prop: 'serverId', values: ON_ORG })).toMatchObject({
      options: [],
      disabled: true,
      placeholder: expect.stringContaining('ServerAvatar did not accept the API token'),
    });
  });
});

describe('triggers', () => {
  const HEALTH_KEY = 'serveravatar_server_health';
  const trigger = (name: string) => serveravatar.triggers()[name];
  const ids = (rows: unknown) => (Array.isArray(rows) ? rows.map((row) => row.id) : rows);
  const servers = (numbers: number[]) => numbers.map((id) => ({ id, name: `server-${id}` }));
  const health = ({ id, status = 'Good', agent = '1' }: { id: number; status?: string; agent?: string }) => ({
    id,
    name: `server-${id}`,
    ip: `203.0.113.${id}`,
    health_status: status,
    health_message: status === 'Good' ? null : 'Disk usage is above 90%.',
    agent_status: agent,
    restart_required: 0,
    redis_password: 'test-redis-password',
  });

  it('new_server remembers the newest server when turned on, then returns only newer ones, newest first', async () => {
    let found = servers([14, 15]);
    const calls = stubApi({ [`GET ${ORG}/servers`]: () => ({ body: { servers: page({ rows: found }) } }) });
    const store = makeStore();
    const ctx = makeContext({ props: ON_ORG, extra: { store } });
    await call({ fn: trigger('new_server')?.onEnable, ctx });
    expect(store.data.get('lastItem')).toBe(15);
    expect(calls).toHaveLength(1);
    expect(calls[0].query).toEqual({ pagination: '1', per_page: '100' });

    expect(await call({ fn: trigger('new_server')?.run, ctx })).toEqual([]);
    found = servers([14, 15, 16, 17]);
    expect(await call({ fn: trigger('new_server')?.run, ctx })).toEqual([
      { id: 17, name: 'server-17' },
      { id: 16, name: 'server-16' },
    ]);
    expect(store.data.get('lastItem')).toBe(17);
  });

  it.each([
    ['oldest first', { first: [10, 11], middle: [14, 15], last: [16, 17] }],
    ['newest first', { first: [17, 16], middle: [15, 14], last: [11, 10] }],
  ])('walks from the newest end of a list sorted %s until it meets the last seen row', async (_order, pages) => {
    const calls = stubApi({
      [`GET ${ORG}/servers`]: (request) => {
        const current = Number(request.query['page'] ?? '1');
        return { body: { servers: page({ rows: servers(current === 1 ? pages.first : current === 2 ? pages.middle : pages.last), current, last: 3 }) } };
      },
    });
    const store = makeStore();
    store.data.set('lastItem', 15);
    expect(ids(await call({ fn: trigger('new_server')?.run, ctx: makeContext({ props: ON_ORG, extra: { store } }) }))).toEqual([17, 16]);
    expect(calls.map((request) => request.query['page'])).toEqual([undefined, '3', '2']);
  });

  it('new_application watches one server or the whole organization, and tests with the five newest', async () => {
    const applications = { body: { applications: page({ rows: [1, 2, 3, 4, 5, 6].map((id) => ({ id, name: `site-${id}` })) }) } };
    const calls = stubApi({ [`GET ${ORG}/applications`]: applications, [`GET ${SERVER}/applications`]: applications });
    expect(ids(await call({ fn: trigger('new_application')?.test, ctx: makeContext({ props: ON_ORG }) }))).toEqual([6, 5, 4, 3, 2]);
    await call({ fn: trigger('new_application')?.onEnable, ctx: makeContext({ props: ON_SERVER }) });
    expect(calls.map((request) => request.path)).toEqual([`${ORG}/applications`, `${SERVER}/applications`]);
  });

  it('new_backup reports the first backup of an empty list, and nothing after a backup is deleted', async () => {
    let found: Record<string, unknown>[] = [];
    stubApi({ [`GET ${ORG}/backups`]: () => ({ body: page({ rows: found }) }) });
    const store = makeStore();
    const ctx = makeContext({ props: ON_ORG, extra: { store } });
    await call({ fn: trigger('new_backup')?.onEnable, ctx });
    expect(store.data.has('lastItem')).toBe(false);
    found = [{ id: 14, status: 'Completed', application: { id: 92, name: 'acme-site' } }];
    expect(await call({ fn: trigger('new_backup')?.run, ctx })).toEqual([{ id: 14, status: 'Completed', application_id: 92, application_name: 'acme-site' }]);
    found = [];
    expect(await call({ fn: trigger('new_backup')?.run, ctx })).toEqual([]);
    found = [{ id: 13 }];
    expect(await call({ fn: trigger('new_backup')?.run, ctx })).toEqual([]);
    expect(store.data.get('lastItem')).toBe(14);
  });

  it('server_status_changed records the first state, fires once for a change of health and not again', async () => {
    let found = [health({ id: 14 }), health({ id: 15 })];
    const calls = stubApi({ [`GET ${ORG}/servers`]: () => ({ body: { servers: found } }) });
    const store = makeStore();
    const ctx = makeContext({ props: ON_ORG, extra: { store } });
    await call({ fn: trigger('server_status_changed')?.onEnable, ctx });
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toEqual([]);
    expect(store.data.get(HEALTH_KEY)).toEqual({ 14: { health_status: 'Good', agent_status: '1' }, 15: { health_status: 'Good', agent_status: '1' } });
    expect(calls).toHaveLength(1);
    expect(calls[0].query).toEqual({});

    found = [health({ id: 14 }), health({ id: 15, status: 'Critical' })];
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toEqual([
      {
        server_id: 15,
        server_name: 'server-15',
        server_ip: '203.0.113.15',
        health_status: 'Critical',
        previous_health_status: 'Good',
        health_message: 'Disk usage is above 90%.',
        agent_status: '1',
        previous_agent_status: '1',
        restart_required: 0,
        changed_at: expect.any(String),
      },
    ]);
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toEqual([]);
    expect(calls).toHaveLength(3);

    found = [health({ id: 14, agent: 'Inspecting' }), health({ id: 15, status: 'Critical' })];
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toMatchObject([
      { server_id: 14, health_status: 'Good', previous_health_status: 'Good', agent_status: 'Inspecting', previous_agent_status: '1' },
    ]);
  });

  it('server_status_changed records a new server without firing and forgets a server that is gone', async () => {
    let found = [health({ id: 14 })];
    stubApi({ [`GET ${ORG}/servers`]: () => ({ body: { servers: found } }) });
    const store = makeStore();
    const ctx = makeContext({ props: ON_ORG, extra: { store } });
    await call({ fn: trigger('server_status_changed')?.run, ctx });
    found = [health({ id: 16, status: 'Critical' })];
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toEqual([]);
    expect(store.data.get(HEALTH_KEY)).toEqual({ 16: { health_status: 'Critical', agent_status: '1' } });
    found = [health({ id: 14, status: 'Critical' }), health({ id: 16 })];
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toMatchObject([{ server_id: 16, health_status: 'Good', previous_health_status: 'Critical' }]);
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toEqual([]);
  });

  it('server_status_changed watches only the chosen server', async () => {
    let found = [health({ id: 14 }), health({ id: 15 })];
    stubApi({ [`GET ${ORG}/servers`]: () => ({ body: { servers: found } }) });
    const store = makeStore();
    const ctx = makeContext({ props: ON_SERVER, extra: { store } });
    await call({ fn: trigger('server_status_changed')?.run, ctx });
    expect(store.data.get(HEALTH_KEY)).toEqual({ 15: { health_status: 'Good', agent_status: '1' } });
    found = [health({ id: 14, status: 'Critical' }), health({ id: 15 })];
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toEqual([]);
    found = [health({ id: 14, status: 'Critical' }), health({ id: 15, status: 'Critical' })];
    expect(await call({ fn: trigger('server_status_changed')?.run, ctx })).toMatchObject([{ server_id: 15, health_status: 'Critical', previous_health_status: 'Good' }]);
  });

  it('server_status_changed tests with the current state of five servers, keeps its state on a republish and forgets it when turned off', async () => {
    stubApi({ [`GET ${ORG}/servers`]: { body: { servers: [1, 2, 3, 4, 5, 6].map((id) => health({ id })) } } });
    const store = makeStore();
    const state = { 15: { health_status: 'Good', agent_status: '1' } };
    store.data.set(HEALTH_KEY, state);
    const ctx = makeContext({ props: ON_ORG, extra: { store } });
    expect(trigger('server_status_changed')).toMatchObject({ displayName: 'Server Health Changed', props: { serverId: { required: false } } });
    const sample = await call({ fn: trigger('server_status_changed')?.test, ctx });
    expect(sample).toHaveLength(5);
    expect(sample).toMatchObject([{ server_id: 1, health_status: 'Good', previous_health_status: null, agent_status: '1', previous_agent_status: null }, {}, {}, {}, {}]);
    expect(Object.keys(trigger('server_status_changed')?.sampleData ?? {})).toEqual(Object.keys(Array.isArray(sample) ? sample[0] : {}));
    expect(JSON.stringify(sample)).not.toContain('test-redis-password');
    await call({ fn: trigger('server_status_changed')?.onEnable, ctx: makeContext({ props: ON_ORG, extra: { store, isRepublish: true } }) });
    expect(store.data.get(HEALTH_KEY)).toEqual(state);
    await call({ fn: trigger('server_status_changed')?.onEnable, ctx });
    expect(store.data.has(HEALTH_KEY)).toBe(false);
    store.data.set(HEALTH_KEY, state);
    await call({ fn: trigger('server_status_changed')?.onDisable, ctx });
    expect(store.data.has(HEALTH_KEY)).toBe(false);
  });
});
