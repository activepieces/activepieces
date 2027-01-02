import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarAuth } from '../auth';
import { serveravatarApi } from './client';

export const serveravatarProps = {
  organization,
  server,
  application,
  domain,
  database,
  systemUser,
  cronJob,
  backup,
  storageProvider,
  wordpressAdmin,
  wordpressPlugin,
  timezone,
  language,
  blueprint,
  choice,
  phpVersion,
  limit,
  onOrganization,
  onServer,
  onApplication,
  siteDomain,
  siteDomainBody,
  organizationPath,
  serverPath,
  applicationPath,
  need,
  segment,
  limitOf,
};

function organization() {
  return dropdown({
    displayName: 'Organization',
    description: 'The ServerAvatar organization to work in.',
    required: true,
    needs: [],
    emptyText: 'No organizations found.',
    load: listOf({ path: () => '/organizations', label: (row) => serveravatarApi.text(row['name']) }),
  });
}

function server({
  displayName = 'Server',
  description = 'The server to work on.',
  required = true,
}: {
  displayName?: string;
  description?: string;
  required?: boolean;
}) {
  return dropdown({
    displayName,
    description,
    required,
    needs: ['organizationId'],
    emptyText: 'No servers found in this organization.',
    load: listOf({
      path: (values) => `${organizationPath(values)}/servers`,
      query: serveravatarApi.PAGED,
      label: (row) => named({ name: row['name'], detail: row['ip'] }),
    }),
  });
}

function application({ description = 'The application (site) to work on.' }: { description?: string }) {
  return dropdown({
    displayName: 'Application',
    description,
    required: true,
    needs: ['organizationId', 'serverId'],
    emptyText: 'No applications found on this server.',
    load: listOf({
      path: (values) => `${serverPath(values)}/applications`,
      label: (row) => named({ name: row['name'], detail: row['primary_domain'] }),
    }),
  });
}

function domain({ description }: { description: string }) {
  return dropdown({
    displayName: 'Domain',
    description,
    required: true,
    needs: ['organizationId', 'serverId', 'applicationId'],
    emptyText: 'This application has no domains.',
    load: listOf({
      path: (values) => `${applicationPath(values)}/application-domains`,
      label: (row) => serveravatarApi.text(row['domain']),
    }),
  });
}

function database({ description, required }: { description: string; required: boolean }) {
  return dropdown({
    displayName: 'Database',
    description,
    required,
    needs: ['organizationId', 'serverId'],
    emptyText: 'No databases found on this server.',
    load: listOf({
      path: (values) => `${serverPath(values)}/databases`,
      query: serveravatarApi.PAGED,
      label: (row) => serveravatarApi.text(row['name']),
    }),
  });
}

function systemUser({
  description,
  required,
  valueKey = 'id',
}: {
  description: string;
  required: boolean;
  valueKey?: 'id' | 'username';
}) {
  return dropdown({
    displayName: 'System User',
    description,
    required,
    needs: ['organizationId', 'serverId'],
    emptyText: 'No system users found on this server.',
    mapHint: valueKey === 'id' ? MAP_ID_HINT : ' You can also map a username from an earlier step.',
    load: listOf({
      path: (values) => `${serverPath(values)}/system-users`,
      query: serveravatarApi.PAGED,
      label: (row) => serveravatarApi.text(row['username']),
      valueKey,
    }),
  });
}

function cronJob({ description }: { description: string }) {
  return dropdown({
    displayName: 'Cron Job',
    description,
    required: true,
    needs: ['organizationId', 'serverId'],
    emptyText: 'No cron jobs found on this server.',
    load: listOf({
      path: (values) => `${serverPath(values)}/cronjobs`,
      query: serveravatarApi.PAGED,
      label: (row) => named({ name: row['name'], detail: row['schedule'] }),
    }),
  });
}

function backup({ description }: { description: string }) {
  return dropdown({
    displayName: 'Backup',
    description,
    required: true,
    needs: ['organizationId'],
    emptyText: 'No backups found in this organization.',
    load: listOf({
      path: (values) => `${organizationPath(values)}/backups`,
      label: (row) =>
        [row['application_name'] ?? row['database_name'] ?? 'Backup', row['created_at'], row['status']]
          .flatMap((part) => serveravatarApi.text(part) ?? [])
          .join(' · '),
    }),
  });
}

function storageProvider({ description }: { description: string }) {
  return dropdown({
    displayName: 'Storage Account',
    description,
    required: true,
    needs: ['organizationId'],
    emptyText: 'No cloud storage accounts found. Connect one in ServerAvatar first.',
    load: listOf({
      path: (values) => `${organizationPath(values)}/cloud-storage-providers`,
      query: serveravatarApi.PAGED,
      label: (row) => named({ name: serveravatarApi.text(row['name']) ?? row['email'], detail: row['provider'] }),
    }),
  });
}

function wordpressAdmin({ description }: { description: string }) {
  return dropdown({
    displayName: 'WordPress Administrator',
    description,
    required: true,
    needs: ['organizationId', 'serverId', 'applicationId'],
    emptyText: 'No WordPress administrators found on this application.',
    mapHint: ' You can also map a WordPress username from an earlier step.',
    load: async ({ token, values }) => {
      const body = await serveravatarApi.call({
        token,
        method: HttpMethod.GET,
        path: `${applicationPath(values)}/wordpress/admins`,
      });
      return toOptions({
        found: serveravatarApi.items(serveravatarApi.isRecord(body) ? body['data'] : undefined),
        valueKey: 'username',
        label: (row) => named({ name: row['name'] ?? row['username'], detail: row['email'] }),
      });
    },
  });
}

function wordpressPlugin({ description }: { description: string }) {
  return dropdown({
    displayName: 'Plugin',
    description,
    required: true,
    needs: ['organizationId', 'serverId', 'applicationId'],
    emptyText: 'No plugins found on this WordPress site.',
    mapHint: ' You can also type or map a plugin slug, for example redis-cache.',
    load: listOf({
      path: (values) => `${applicationPath(values)}/wordpress-toolkit/plugins/list`,
      valueKey: 'name',
      label: (row) => named({ name: row['title'] ?? row['name'], detail: row['status'] }),
    }),
  });
}

function timezone({
  displayName = 'Timezone',
  description = 'The timezone of the WordPress site. Leave empty for the WordPress default.',
  advanced = true,
}: {
  displayName?: string;
  description?: string;
  advanced?: boolean;
}) {
  return dropdown({
    displayName,
    description,
    required: false,
    advanced,
    needs: [],
    emptyText: 'ServerAvatar returned no timezones.',
    mapHint: '',
    load: async ({ token }) => {
      const body = await serveravatarApi.call({ token, method: HttpMethod.GET, path: '/timezone' });
      return Object.entries(serveravatarApi.isRecord(body) ? body : {}).map(([value, label]) => ({
        label: serveravatarApi.text(label) ?? value,
        value,
      }));
    },
  });
}

function language() {
  return dropdown({
    displayName: 'Site Language',
    description: 'The language of the WordPress site. Leave empty for English.',
    required: false,
    advanced: true,
    needs: [],
    emptyText: 'ServerAvatar returned no languages.',
    mapHint: '',
    load: listOf({
      path: () => '/wp/languages',
      valueKey: 'english_name',
      label: (row) => named({ name: row['english_name'], detail: row['native_name'] }),
    }),
  });
}

function blueprint() {
  return dropdown({
    displayName: 'Blueprint',
    description:
      'A WordPress blueprint (themes, plugins and settings) to apply after the installation. Needs the WordPress Toolkit add-on. Leave empty for a plain WordPress site.',
    required: false,
    advanced: true,
    needs: ['organizationId'],
    emptyText: 'No blueprints found. They need the WordPress Toolkit add-on.',
    load: listOf({
      path: (values) => `${organizationPath(values)}/wordpress-blueprints`,
      label: (row) => serveravatarApi.text(row['name']),
    }),
  });
}

function choice({
  displayName,
  description,
  required,
  advanced = false,
  defaultValue,
  options,
}: {
  displayName: string;
  description: string;
  required: boolean;
  advanced?: boolean;
  defaultValue?: string;
  options: (string | { label: string; value: string })[];
}) {
  return Property.StaticDropdown({
    displayName,
    description,
    required,
    advanced,
    defaultValue,
    options: {
      options: options.map((option) => (typeof option === 'string' ? { label: option, value: option } : option)),
    },
  });
}

function phpVersion({
  required = true,
  description = 'The PHP version of the application. It must be installed on the server.',
}: {
  required?: boolean;
  description?: string;
}) {
  return choice({
    displayName: 'PHP Version',
    description,
    required,
    options: PHP_VERSIONS,
  });
}

function limit() {
  return Property.Number({
    displayName: 'Maximum Results',
    description: 'The most rows to return. Leave empty for 100.',
    required: false,
    defaultValue: DEFAULT_LIMIT,
  });
}

function onOrganization() {
  return { organizationId: organization() };
}

function onServer() {
  return { ...onOrganization(), serverId: server({}) };
}

function onApplication() {
  return { ...onServer(), applicationId: application({}) };
}

function siteDomain() {
  return {
    temporaryDomain: Property.Checkbox({
      displayName: 'Use a Temporary ServerAvatar Domain',
      description: 'Turn on to put the site on a free ServerAvatar test domain instead of your own domain.',
      required: false,
      defaultValue: false,
    }),
    domain: Property.ShortText({
      displayName: 'Domain',
      description:
        'The domain of the site, for example example.com. When Use a Temporary ServerAvatar Domain is on, enter only the subdomain name, for example acme-site.',
      required: true,
    }),
  };
}

function siteDomainBody(props: Record<string, unknown>): Record<string, unknown> {
  const name = need({ value: props['domain'], label: 'Domain' });
  return props['temporaryDomain'] === true
    ? { temp_domain: true, temp_sub_domain_name: name }
    : { temp_domain: false, hostname: name };
}

function organizationPath(props: Record<string, unknown>): string {
  return `/organizations/${segment({ value: props['organizationId'], label: 'Organization' })}`;
}

function serverPath(props: Record<string, unknown>): string {
  return `${organizationPath(props)}/servers/${segment({ value: props['serverId'], label: 'Server' })}`;
}

function applicationPath(props: Record<string, unknown>): string {
  return `${serverPath(props)}/applications/${segment({ value: props['applicationId'], label: 'Application' })}`;
}

function need({ value, label }: { value: unknown; label: string }): string {
  const found = serveravatarApi.text(value);
  if (found === undefined) {
    throw new Error(`${label} is required.`);
  }
  return found;
}

function segment({ value, label }: { value: unknown; label: string }): string {
  return encodeURIComponent(need({ value, label }));
}

function limitOf(value: unknown): number {
  const found = serveravatarApi.number(value);
  return found === undefined || found < 1 ? DEFAULT_LIMIT : Math.floor(found);
}

function dropdown({
  displayName,
  description,
  required,
  advanced = false,
  needs,
  emptyText,
  mapHint = MAP_ID_HINT,
  load,
}: {
  displayName: string;
  description: string;
  required: boolean;
  advanced?: boolean;
  needs: Need[];
  emptyText: string;
  mapHint?: string;
  load: (context: { token: string; values: Record<string, unknown> }) => Promise<Option[]>;
}) {
  return Property.Dropdown({
    auth: serveravatarAuth,
    displayName,
    description: `${description}${mapHint}`,
    required,
    advanced,
    refreshers: needs,
    options: async (values) => {
      const token = values.auth?.secret_text;
      if (token === undefined) {
        return unavailable('Please connect your account first');
      }
      const missing = needs.find((key) => serveravatarApi.text(values[key]) === undefined);
      if (missing !== undefined) {
        return unavailable(`Please select ${NEED_LABELS[missing]} first`);
      }
      try {
        const options = await load({ token, values });
        return options.length === 0 ? { options, disabled: false, placeholder: emptyText } : { options, disabled: false };
      } catch (error) {
        return unavailable(error instanceof Error ? error.message : 'ServerAvatar could not be reached.');
      }
    },
  });
}

function listOf({
  path,
  query,
  label,
  valueKey = 'id',
}: {
  path: (values: Record<string, unknown>) => string;
  query?: Record<string, string>;
  label: (row: Record<string, unknown>) => string | undefined;
  valueKey?: string;
}) {
  return async ({ token, values }: { token: string; values: Record<string, unknown> }): Promise<Option[]> =>
    toOptions({
      found: await serveravatarApi.list({ token, path: path(values), query, limit: OPTIONS_LIMIT }),
      valueKey,
      label,
    });
}

function toOptions({
  found,
  valueKey,
  label,
}: {
  found: Record<string, unknown>[];
  valueKey: string;
  label: (row: Record<string, unknown>) => string | undefined;
}): Option[] {
  return found.flatMap((row) => {
    const value = serveravatarApi.text(row[valueKey]);
    return value === undefined ? [] : [{ label: label(row) || value, value }];
  });
}

function named({ name, detail }: { name: unknown; detail: unknown }): string | undefined {
  const main = serveravatarApi.text(name);
  const extra = serveravatarApi.text(detail);
  return main !== undefined && extra !== undefined && main !== extra ? `${main} (${extra})` : (main ?? extra);
}

function unavailable(placeholder: string) {
  return { options: [], disabled: true, placeholder };
}

type Need = 'organizationId' | 'serverId' | 'applicationId';
type Option = { label: string; value: string };

const DEFAULT_LIMIT = 100;
const OPTIONS_LIMIT = 200;
const MAP_ID_HINT = ' You can also map an ID from an earlier step.';
const NEED_LABELS: Record<Need, string> = {
  organizationId: 'an organization',
  serverId: 'a server',
  applicationId: 'an application',
};
const PHP_VERSIONS = ['7.2', '7.3', '7.4', '8.0', '8.1', '8.2', '8.3', '8.4', '8.5'];
