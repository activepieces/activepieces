import { isIP } from 'net';
import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

const SERVICES = [
  'apache2',
  'nginx',
  'mysql',
  'mariadb',
  'mongod',
  'php7.0-fpm',
  'php7.1-fpm',
  'php7.2-fpm',
  'php7.3-fpm',
  'php7.4-fpm',
  'php8.0-fpm',
  'php8.1-fpm',
  'php8.2-fpm',
  'php8.3-fpm',
  'php8.4-fpm',
  'php8.5-fpm',
  'postfix',
  'ssh',
  'ufw',
  'redis',
];

export const serverActions = [
  serveravatarActions.finder({
    name: 'find_servers',
    displayName: 'Find Servers',
    description: 'List the servers of an organization',
    ai: 'Lists the servers of a ServerAvatar organization as rows with name, IP address, web server, PHP versions and health. Use it to look a server up by name or IP before acting on it. Returns an empty list when there are none.',
    props: serveravatarProps.onOrganization(),
    path: (props) => `${serveravatarProps.organizationPath(props)}/servers`,
    query: () => serveravatarApi.PAGED,
  }),
  serveravatarActions.simple({
    name: 'get_server',
    displayName: 'Get Server',
    description: 'Read the details of one server',
    ai: 'Reads one ServerAvatar server: name, IP address, operating system, web server, database type and installed PHP versions. Fails when the server does not exist.',
    idempotent: true,
    classification: 'READ',
    props: serveravatarProps.onServer(),
    request: (props) => ({ method: HttpMethod.GET, path: serveravatarProps.serverPath(props) }),
    key: 'server',
  }),
  serveravatarActions.simple({
    name: 'get_server_resource_usage',
    displayName: 'Get Server Resource Usage',
    description: 'Read the disk, memory and load of a server right now',
    ai: 'Reads the current resource usage of one ServerAvatar server: disk total and used, memory and swap total and available, load, cores and uptime. Use it to check server health; it reads live values and stores nothing.',
    idempotent: true,
    classification: 'READ',
    props: serveravatarProps.onServer(),
    request: (props) => ({ method: HttpMethod.GET, path: `${serveravatarProps.serverPath(props)}/usage` }),
  }),
  serveravatarActions.simple({
    name: 'get_server_services',
    displayName: 'Get Server Services',
    description: 'List the services of a server and whether each one is running',
    ai: 'Lists the services of one ServerAvatar server (web server, database, PHP-FPM, mail, SSH and others) as rows with running status and RAM and CPU use. Use it to see which service is down before using Restart Service.',
    idempotent: true,
    classification: 'SEARCH',
    props: serveravatarProps.onServer(),
    request: (props) => ({ method: HttpMethod.GET, path: `${serveravatarProps.serverPath(props)}/services` }),
    output: 'rows',
  }),
  serveravatarActions.simple({
    name: 'restart_service',
    displayName: 'Restart Service',
    description: 'Restart, reload, start or stop one service on a server',
    ai: 'Restarts, reloads, starts or stops one service (for example nginx, mysql or php8.3-fpm) on a ServerAvatar server. Stopping or restarting a web server, database or PHP service interrupts every site on the server that uses it. Use Get Server Services first to see what runs.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onServer(),
      service: serveravatarProps.choice({
        displayName: 'Service',
        description: 'The service to act on. It must be installed on the server; Get Server Services lists what is.',
        required: true,
        options: SERVICES,
      }),
      action: serveravatarProps.choice({
        displayName: 'Action',
        description: 'What to do with the service. Sites that use the service are interrupted while it restarts, and stay down while it is stopped.',
        required: true,
        defaultValue: 'restart',
        options: [
          { label: 'Restart', value: 'restart' },
          { label: 'Reload', value: 'reload' },
          { label: 'Start', value: 'start' },
          { label: 'Stop', value: 'stop' },
        ],
      }),
    },
    request: (props) => ({
      method: HttpMethod.POST,
      path: `${serveravatarProps.serverPath(props)}/services`,
      body: {
        service: serveravatarProps.need({ value: props['service'], label: 'Service' }),
        action: serveravatarProps.need({ value: props['action'], label: 'Action' }),
      },
    }),
  }),
  serveravatarActions.simple({
    name: 'restart_server',
    displayName: 'Restart Server',
    description: 'Reboot a server. Every site on the server goes down until the restart is done.',
    ai: 'Reboots one ServerAvatar server. Every site and database on it is unreachable until the restart finishes, so use it only when asked to. Each call restarts the server again.',
    idempotent: false,
    classification: 'WRITE',
    props: serveravatarProps.onServer(),
    request: (props) => ({ method: HttpMethod.GET, path: `${serveravatarProps.serverPath(props)}/restart` }),
  }),

  serveravatarActions.define({
    name: 'unban_ip',
    displayName: 'Unban IP Address',
    description: 'Take an IP address off the Fail2ban ban list of a server, so it can connect again',
    ai: 'Removes one IPv4 or IPv6 address from the Fail2ban ban list of a ServerAvatar server, for example when a customer was locked out after too many wrong passwords. Fails when Fail2ban is not turned on for the server.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onServer(),
      ip: Property.ShortText({
        displayName: 'IP Address',
        description: 'The banned IPv4 or IPv6 address to let in again, for example 203.0.113.10.',
        required: true,
      }),
    },
    run: async ({ token, props }) => {
      const ip = serveravatarProps.need({ value: props['ip'], label: 'IP Address' });
      if (isIP(ip) === 0) {
        throw new Error('IP Address must be a valid IPv4 or IPv6 address, for example 203.0.113.10.');
      }
      const path = `${serveravatarProps.serverPath(props)}/fail2ban`;
      const body = await serveravatarApi.call({ token, method: HttpMethod.GET, path });
      const setting = serveravatarApi.isRecord(body) && serveravatarApi.isRecord(body['setting']) ? body['setting'] : {};
      const id = serveravatarApi.text(setting['id']);
      if (id === undefined) {
        throw new Error('Fail2ban is not turned on for this server.');
      }
      const answer = await serveravatarApi.call({
        token,
        method: HttpMethod.POST,
        path: `${path}/${encodeURIComponent(id)}/unban-ip`,
        body: { ip },
      });
      return { ip, message: serveravatarApi.one({ body: answer })['message'] ?? null };
    },
  }),
  serveravatarActions.simple({
    name: 'add_firewall_rule',
    displayName: 'Add Firewall Rule',
    description: 'Allow or deny traffic to a port or a range of ports on a server',
    ai: 'Adds one rule to the firewall of a ServerAvatar server that allows or denies traffic to a port or a range of ports, from every address or from one IPv4 address. The firewall must be turned on for the server. Denying the SSH port can lock everyone out of the server. A rule that already exists is refused.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onServer(),
      startPort: Property.Number({
        displayName: 'Port',
        description: 'The port the rule is for, from 1 to 65534. For a range of ports this is the first one.',
        required: true,
      }),
      endPort: Property.Number({
        displayName: 'End Port',
        description: 'Only for a range of ports: the last port, higher than Port. A range needs the TCP or UDP protocol.',
        required: false,
      }),
      traffic: serveravatarProps.choice({
        displayName: 'Traffic',
        description: 'Allow lets the traffic in. Deny blocks it; denying the SSH port can lock you out of the server.',
        required: true,
        options: [
          { label: 'Allow', value: 'allow' },
          { label: 'Deny', value: 'deny' },
        ],
      }),
      protocol: serveravatarProps.choice({
        displayName: 'Protocol',
        description: 'The protocol the rule is for.',
        required: true,
        defaultValue: 'tcp',
        options: [
          { label: 'TCP', value: 'tcp' },
          { label: 'UDP', value: 'udp' },
          { label: 'All', value: 'all' },
        ],
      }),
      ip: Property.ShortText({
        displayName: 'IP Address',
        description: 'Only apply the rule to traffic from this IPv4 address, for example 203.0.113.10. Leave empty for every address.',
        required: false,
      }),
      description: Property.ShortText({
        displayName: 'Description',
        description: 'A short note on what the rule is for.',
        required: false,
      }),
    },
    request: (props) => {
      const ip = serveravatarApi.text(props['ip']);
      if (ip !== undefined && isIP(ip) !== 4) {
        throw new Error('IP Address must be a valid IPv4 address, for example 203.0.113.10.');
      }
      return {
        method: HttpMethod.POST,
        path: `${serveravatarProps.serverPath(props)}/firewall-rules`,
        body: {
          start_port: port({ value: props['startPort'], label: 'Port' }),
          ...(serveravatarApi.text(props['endPort']) === undefined ? {} : { end_port: port({ value: props['endPort'], label: 'End Port' }) }),
          traffic: serveravatarProps.need({ value: props['traffic'], label: 'Traffic' }),
          protocol: serveravatarApi.text(props['protocol']) ?? 'tcp',
          ...serveravatarApi.defined({ ip, description: serveravatarApi.text(props['description']) }),
        },
      };
    },
    key: 'firewallRule',
  }),
];

function port({ value, label }: { value: unknown; label: string }): number {
  const found = serveravatarApi.number(value);
  if (found === undefined || !Number.isInteger(found) || found < 1 || found > 65534) {
    throw new Error(`${label} must be a whole number from 1 to 65534.`);
  }
  return found;
}
