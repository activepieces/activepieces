import { DedupeStrategy, HttpMethod, Polling, pollingHelper } from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  createTrigger,
  InputPropertyMap,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { serveravatarAuth } from '../auth';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

const SERVER_SAMPLE = {
  id: 14,
  organization_id: 5,
  provider_name: 'lightsail',
  ip: '203.0.113.10',
  name: 'acme-server',
  hostname: 'ip-172-26-3-160',
  operating_system: 'ubuntu',
  version: '22.04',
  web_server: 'nginx',
  database_type: 'mysql',
  health_status: 'Good',
  created_at: '2026-11-18 20:27:47',
};

export const serveravatarTriggers = [
  newRowTrigger({
    name: 'new_application',
    displayName: 'New Application',
    what: 'a new application (site) is created on a server or anywhere in the organization',
    props: {
      ...serveravatarProps.onOrganization(),
      serverId: serveravatarProps.server({
        description: 'Only applications created on this server. Leave empty for every server in the organization.',
        required: false,
      }),
    },
    path: (props) =>
      `${
        serveravatarApi.text(props['serverId']) === undefined
          ? serveravatarProps.organizationPath(props)
          : serveravatarProps.serverPath(props)
      }/applications`,
    sampleData: {
      id: 93,
      name: 'acme-site',
      primary_domain: 'example.com',
      framework: 'wordpress',
      active: 1,
      size: 0,
      ssl: 'automatic',
      server_id: 15,
      created_at: '2026-11-28 23:23:22',
      updated_at: '2026-11-28 23:23:27',
    },
  }),
  newRowTrigger({
    name: 'new_server',
    displayName: 'New Server',
    what: 'a new server is added to the organization',
    props: serveravatarProps.onOrganization(),
    path: (props) => `${serveravatarProps.organizationPath(props)}/servers`,
    query: serveravatarApi.PAGED,
    sampleData: SERVER_SAMPLE,
  }),
  newRowTrigger({
    name: 'new_backup',
    displayName: 'New Backup',
    what: 'a new backup appears in the organization, whether it ran on a schedule or was started by hand',
    props: serveravatarProps.onOrganization(),
    path: (props) => `${serveravatarProps.organizationPath(props)}/backups`,
    sampleData: {
      id: 14,
      organization_id: 5,
      cloud_storage_provider_id: 1,
      application_id: 92,
      database_id: 51,
      application_size: 73.81,
      database_size: 0.13,
      status: 'Completed',
      provider: 'gdrive',
      total_size: 73.94,
      application_name: 'acme-site',
      database_name: 'acme_db',
      created_at: '2026-11-11 11:12:22',
      expires_at: '2026-11-18 11:12:22',
    },
  }),
  createTrigger({
    auth: serveravatarAuth,
    name: 'server_status_changed',
    classification: 'READ',
    displayName: 'Server Health Changed',
    description: 'Triggers when the health or the agent connection of a server changes',
    aiMetadata: {
      description:
        'Fires once for each server whose health status (for example Good or Critical) or agent status differs from the previous check (every few minutes), with the previous and the new values. Watches one server or every server of the organization. The first check after the flow is turned on only records the state, and so does the first check that sees a new server.',
    },
    type: TriggerStrategy.POLLING,
    props: {
      ...serveravatarProps.onOrganization(),
      serverId: serveravatarProps.server({
        description: 'Only watch this server. Leave empty to watch every server in the organization.',
        required: false,
      }),
    },
    sampleData: {
      server_id: 15,
      server_name: 'acme-server',
      server_ip: '203.0.113.10',
      health_status: 'Critical',
      previous_health_status: 'Good',
      health_message: 'Disk usage is above 90%.',
      agent_status: '1',
      previous_agent_status: '1',
      restart_required: 0,
      changed_at: '2026-11-28T23:23:22.000Z',
    },
    async onEnable(context) {
      if (context.isRepublish !== true) {
        await context.store.delete(HEALTH_KEY);
      }
    },
    async onDisable(context) {
      await context.store.delete(HEALTH_KEY);
    },
    async run(context) {
      const current = await readHealth({ token: context.auth.secret_text, props: context.propsValue });
      const stored = await context.store.get<unknown>(HEALTH_KEY);
      const previous = serveravatarApi.isRecord(stored) ? stored : undefined;
      await context.store.put(
        HEALTH_KEY,
        Object.fromEntries(
          current.map((row) => [String(row.server_id), { health_status: row.health_status, agent_status: row.agent_status }])
        )
      );
      return current.flatMap((row) => {
        const before = previous?.[String(row.server_id)];
        if (
          !serveravatarApi.isRecord(before) ||
          (before['health_status'] === row.health_status && before['agent_status'] === row.agent_status)
        ) {
          return [];
        }
        return [
          {
            ...row,
            previous_health_status: before['health_status'] ?? null,
            previous_agent_status: before['agent_status'] ?? null,
          },
        ];
      });
    },
    async test(context) {
      const current = await readHealth({ token: context.auth.secret_text, props: context.propsValue });
      return current.slice(0, 5);
    },
  }),
];

function newRowTrigger({
  name,
  displayName,
  what,
  props,
  path,
  query,
  sampleData,
}: {
  name: string;
  displayName: string;
  what: string;
  props: InputPropertyMap;
  path: (props: Record<string, unknown>) => string;
  query?: Record<string, string>;
  sampleData: Record<string, unknown>;
}) {
  const polling: Polling<AppConnectionValueForAuthProperty<typeof serveravatarAuth>, Record<string, unknown>> = {
    strategy: DedupeStrategy.LAST_ITEM,
    items: async ({ auth, propsValue, lastItemId }) => {
      const found = await serveravatarApi.newest({
        token: auth.secret_text,
        path: path(propsValue),
        query,
        afterId: serveravatarApi.number(lastItemId),
      });
      return found.map((row) => ({ id: serveravatarApi.number(row['id']) ?? null, data: row }));
    },
  };
  return createTrigger({
    auth: serveravatarAuth,
    name,
    classification: 'READ',
    displayName,
    description: `Triggers when ${what}`,
    aiMetadata: {
      description: `Fires once for each new row when ${what}. ServerAvatar has no webhooks, so it checks every few minutes and only reports rows created after the flow was turned on.`,
    },
    type: TriggerStrategy.POLLING,
    props,
    sampleData,
    async test(context) {
      return pollingHelper.test(polling, context);
    },
    async onEnable(context) {
      await pollingHelper.onEnable(polling, context);
    },
    async onDisable(context) {
      await pollingHelper.onDisable(polling, context);
    },
    async run(context) {
      return pollingHelper.poll(polling, context);
    },
  });
}

async function readHealth({ token, props }: { token: string; props: Record<string, unknown> }) {
  const body = await serveravatarApi.call({
    token,
    method: HttpMethod.GET,
    path: `${serveravatarProps.organizationPath(props)}/servers`,
  });
  const wanted = serveravatarApi.text(props['serverId']);
  const changedAt = new Date().toISOString();
  return serveravatarApi
    .items(body)
    .filter((server) => wanted === undefined || serveravatarApi.text(server['id']) === wanted)
    .map((server) => ({
      server_id: server['id'] ?? null,
      server_name: server['name'] ?? null,
      server_ip: server['ip'] ?? null,
      health_status: server['health_status'] ?? null,
      previous_health_status: null,
      health_message: server['health_message'] ?? null,
      agent_status: server['agent_status'] ?? null,
      previous_agent_status: null,
      restart_required: server['restart_required'] ?? null,
      changed_at: changedAt,
    }));
}

const HEALTH_KEY = 'serveravatar_server_health';
