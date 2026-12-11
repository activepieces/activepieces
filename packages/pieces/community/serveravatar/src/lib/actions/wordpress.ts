import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

const UPDATES: Record<string, { path: string; body?: Record<string, unknown> }> = {
  core: { path: 'core-update' },
  plugins: { path: 'plugins/update-all' },
  themes: { path: 'themes/update-all' },
  database: { path: 'database/update', body: { dry_run: 'false' } },
};

export const wordpressActions = [
  serveravatarActions.simple({
    name: 'create_wordpress_login_link',
    displayName: 'Create WordPress Login Link',
    description:
      'Create a link that signs in to a WordPress site as one of its administrators, without a password. Treat the link like a password.',
    ai: 'Creates a magic login link for one administrator of a WordPress site on ServerAvatar. Whoever opens the link is signed in as that administrator, so treat it like a password and send it only to the person it is for. Each call creates a new link.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      adminUsername: serveravatarProps.wordpressAdmin({ description: 'The WordPress administrator the link signs in as.' }),
    },
    request: (props) => ({
      method: HttpMethod.GET,
      path: `${serveravatarProps.applicationPath(props)}/wordpress/admins/${serveravatarProps.segment({
        value: props['adminUsername'],
        label: 'WordPress Administrator',
      })}/create-magic-link`,
    }),
    key: 'data',
  }),
  serveravatarActions.simple({
    name: 'get_wordpress_summary',
    displayName: 'Get WordPress Summary',
    description: 'Read the WordPress version of a site and whether updates are waiting',
    ai: 'Reads the WordPress Toolkit summary of one WordPress site on ServerAvatar: core version, whether a core or database update is available, and security settings. Needs the WordPress Toolkit add-on. Use it to decide whether to run Update WordPress.',
    idempotent: true,
    classification: 'READ',
    props: serveravatarProps.onApplication(),
    request: (props) => ({ method: HttpMethod.GET, path: toolkitPath({ props, path: 'summary' }) }),
    key: 'response.summary',
  }),
  serveravatarActions.simple({
    name: 'update_wordpress',
    displayName: 'Update WordPress',
    description: 'Update WordPress core, all plugins, all themes or the database of a site to the latest version',
    ai: 'Updates one part of a WordPress site on ServerAvatar to the latest version: WordPress core, all plugins, all themes, or the database schema (run that after a core update). Needs the WordPress Toolkit add-on. An update can break a site, so take a backup first; running it again when nothing is left to update is harmless.',
    idempotent: true,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      what: serveravatarProps.choice({
        displayName: 'What to Update',
        description: 'The part of the WordPress site to update. Run Database after WordPress core.',
        required: true,
        options: [
          { label: 'WordPress core', value: 'core' },
          { label: 'All plugins', value: 'plugins' },
          { label: 'All themes', value: 'themes' },
          { label: 'Database', value: 'database' },
        ],
      }),
    },
    request: (props) => {
      const update = UPDATES[serveravatarProps.need({ value: props['what'], label: 'What to Update' })];
      if (update === undefined) {
        throw new Error('What to Update must be "core", "plugins", "themes" or "database".');
      }
      return { method: HttpMethod.PATCH, path: toolkitPath({ props, path: update.path }), body: update.body };
    },
    key: 'response',
  }),
  serveravatarActions.simple({
    name: 'clear_wordpress_cache',
    displayName: 'Clear WordPress Cache',
    description: 'Flush the object and page cache of a WordPress site',
    ai: 'Flushes the WordPress object and page cache of one site on ServerAvatar, where the site supports it. Needs the WordPress Toolkit add-on. Use it after a content or plugin change that visitors do not see yet. Safe to retry.',
    idempotent: true,
    classification: 'WRITE',
    props: serveravatarProps.onApplication(),
    request: (props) => ({ method: HttpMethod.PATCH, path: toolkitPath({ props, path: 'cache/flush' }) }),
    key: 'response',
  }),

  serveravatarActions.define({
    name: 'wordpress_search_replace',
    displayName: 'Search and Replace in WordPress Database',
    description:
      'Replace a text everywhere in the database of a WordPress site, for example the old domain after a move. Previews by default; turn Preview Only off to write.',
    ai: 'Runs a search and replace over the whole database of one WordPress site on ServerAvatar, typically an old URL for a new one after a domain change. With Preview Only on (the default) it only counts what would change. With Preview Only off it rewrites live data and cannot be undone, so take a backup first. Needs the WordPress Toolkit add-on.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: {
      ...serveravatarProps.onApplication(),
      search: Property.ShortText({
        displayName: 'Search For',
        description: 'The exact text to find in the database, for example https://old-domain.com.',
        required: true,
      }),
      replace: Property.ShortText({
        displayName: 'Replace With',
        description: 'The text to put in its place, for example https://new-domain.com.',
        required: true,
      }),
      previewOnly: Property.Checkbox({
        displayName: 'Preview Only',
        description: 'On: only report what would change. Off: write the changes to the live database, which cannot be undone.',
        required: false,
        defaultValue: true,
      }),
    },
    run: async ({ token, props }) => {
      const search = props['search'];
      const replace = props['replace'];
      if (typeof search !== 'string' || search.trim() === '') {
        throw new Error('Search For is required.');
      }
      if (typeof replace !== 'string' || replace === '') {
        throw new Error('Replace With is required.');
      }
      const previewOnly = props['previewOnly'] !== false;
      const body = await serveravatarApi.call({
        token,
        method: HttpMethod.PATCH,
        path: toolkitPath({ props, path: 'search-replace' }),
        body: { search, replace, dry_run: previewOnly ? 'true' : 'false' },
      });
      const response = serveravatarApi.isRecord(body) && serveravatarApi.isRecord(body['response']) ? body['response'] : {};
      return {
        preview_only: previewOnly,
        status: response['status'] ?? null,
        message: response['message'] ?? null,
        summary: response['summary'] ?? null,
        changes: serveravatarApi
          .records(response['results'])
          .filter((row) => (serveravatarApi.number(row['replacements']) ?? 0) > 0)
          .map((row) => `${serveravatarApi.text(row['table']) ?? ''}.${serveravatarApi.text(row['column']) ?? ''}: ${String(row['replacements'])}`)
          .join(', '),
      };
    },
  }),
  serveravatarActions.simple({
    name: 'set_wordpress_plugin_state',
    displayName: 'Activate or Deactivate WordPress Plugin',
    description: 'Turn one installed plugin of a WordPress site on or off',
    ai: 'Activates or deactivates one installed plugin of a WordPress site on ServerAvatar, by its slug. Deactivating keeps the plugin and its settings but turns its features off, which can change how the site looks or works. Needs the WordPress Toolkit add-on. Safe to retry.',
    idempotent: true,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      plugin: serveravatarProps.wordpressPlugin({ description: 'The installed plugin to turn on or off.' }),
      state: serveravatarProps.choice({
        displayName: 'Activate or Deactivate',
        description: 'Activate turns the plugin on. Deactivate turns it off and keeps it installed.',
        required: true,
        options: [
          { label: 'Activate', value: 'activate' },
          { label: 'Deactivate', value: 'deactivate' },
        ],
      }),
    },
    request: (props) => {
      const action = serveravatarProps.need({ value: props['state'], label: 'Activate or Deactivate' });
      if (action !== 'activate' && action !== 'deactivate') {
        throw new Error('Activate or Deactivate must be "activate" or "deactivate".');
      }
      return {
        method: HttpMethod.PATCH,
        path: toolkitPath({ props, path: 'plugins/toggle' }),
        body: { plugin: serveravatarProps.need({ value: props['plugin'], label: 'Plugin' }), action },
      };
    },
    key: 'response',
  }),
];

function toolkitPath({ props, path }: { props: Record<string, unknown>; path: string }): string {
  return `${serveravatarProps.applicationPath(props)}/wordpress-toolkit/${path}`;
}
