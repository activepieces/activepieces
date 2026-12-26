import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

const SCHEDULES = [
  { label: 'Every minute', value: 'everyMinute' },
  { label: 'Every 5 minutes', value: 'every5Minutes' },
  { label: 'Every 10 minutes', value: 'every10Minutes' },
  { label: 'Every 15 minutes', value: 'every15Minutes' },
  { label: 'Every 30 minutes', value: 'every30Minutes' },
  { label: 'Every hour', value: 'everyHour' },
  { label: 'Every 3 hours', value: 'every3Hours' },
  { label: 'Every 6 hours', value: 'every6Hours' },
  { label: 'Every 12 hours', value: 'every12Hours' },
  { label: 'Every day', value: 'everyDay' },
  { label: 'Every week (on Sunday)', value: 'everyWeek' },
  { label: 'Every month', value: 'everyMonth' },
  { label: 'Custom (set the fields in the Advanced section)', value: 'custom' },
];
const CUSTOM_FIELDS = [
  { prop: 'minute', field: 'minute', displayName: 'Minute' },
  { prop: 'hour', field: 'hour', displayName: 'Hour' },
  { prop: 'dayOfMonth', field: 'day_of_month', displayName: 'Day of Month' },
  { prop: 'month', field: 'month', displayName: 'Month' },
  { prop: 'dayOfWeek', field: 'day_of_week', displayName: 'Day of Week' },
];

export const cronActions = [
  serveravatarActions.finder({
    name: 'find_cron_jobs',
    displayName: 'Find Cron Jobs',
    description: 'List the cron jobs of a server',
    ai: 'Lists the cron jobs of one ServerAvatar server as rows with name, command, schedule, system user and whether each is enabled. Use it to find the ID of a cron job.',
    props: serveravatarProps.onServer(),
    path: (props) => cronJobsPath(props),
    query: () => serveravatarApi.PAGED,
  }),
  serveravatarActions.simple({
    name: 'create_cron_job',
    displayName: 'Create Cron Job',
    description: 'Run a command on a server on a schedule',
    ai: 'Creates a cron job on a ServerAvatar server: a command that a system user runs on a preset schedule (from every minute to every month) or on a custom schedule. Each call creates a new cron job, and a name that already exists is refused.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onServer(),
      name: Property.ShortText({
        displayName: 'Name',
        description: 'A name for the cron job. Letters and numbers only.',
        required: true,
      }),
      command: Property.LongText({
        displayName: 'Command',
        description: 'The command to run, for example php /home/user/site/public_html/wp-cron.php.',
        required: true,
      }),
      schedule: serveravatarProps.choice({
        displayName: 'Schedule',
        description: 'How often the command runs.',
        required: true,
        options: SCHEDULES,
      }),
      systemUser: serveravatarProps.systemUser({
        description: 'The system user that runs the command.',
        required: true,
        valueKey: 'username',
      }),
      ...Object.fromEntries(
        CUSTOM_FIELDS.map(({ prop, displayName }) => [
          prop,
          Property.ShortText({
            displayName,
            description: `Only used when Schedule is Custom: the ${displayName.toLowerCase()} part of the cron schedule, as a number.`,
            required: false,
            advanced: true,
          }),
        ])
      ),
    },
    request: (props) => {
      const schedule = serveravatarProps.need({ value: props['schedule'], label: 'Schedule' });
      return {
        method: HttpMethod.POST,
        path: cronJobsPath(props),
        body: {
          name: serveravatarProps.need({ value: props['name'], label: 'Name' }),
          command: serveravatarProps.need({ value: props['command'], label: 'Command' }),
          schedule,
          system_user: serveravatarProps.need({ value: props['systemUser'], label: 'System User' }),
          ...(schedule === 'custom'
            ? Object.fromEntries(
                CUSTOM_FIELDS.flatMap(({ prop, field }) => {
                  const value = serveravatarApi.text(props[prop]);
                  return value === undefined ? [] : [[field, serveravatarApi.numericId(value)]];
                })
              )
            : {}),
        },
      };
    },
    key: 'cronjob',
  }),
  serveravatarActions.switcher({
    name: 'enable_disable_cron_job',
    displayName: 'Enable or Disable Cron Job',
    description: 'Pause a cron job by disabling it, or start it again by enabling it',
    ai: 'Enables or disables one cron job on a ServerAvatar server. A disabled cron job is kept but does not run. It reads the cron job first and changes nothing when it is already in the wanted state, so it is safe to retry.',
    noun: 'cron job',
    props: {
      ...serveravatarProps.onServer(),
      cronJobId: serveravatarProps.cronJob({ description: 'The cron job to enable or disable.' }),
    },
    path: (props) => cronJobPath(props),
    key: 'cronjob',
    field: 'enabled',
  }),
  serveravatarActions.simple({
    name: 'delete_cron_job',
    displayName: 'Delete Cron Job',
    description: 'Delete a cron job from a server. Its command stops running at once.',
    ai: 'Permanently deletes one cron job from a ServerAvatar server, so its command no longer runs. To only pause it use Enable or Disable Cron Job. Fails when the cron job does not exist.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: {
      ...serveravatarProps.onServer(),
      cronJobId: serveravatarProps.cronJob({ description: 'The cron job to delete.' }),
    },
    request: (props) => ({ method: HttpMethod.DELETE, path: cronJobPath(props) }),
  }),
];

function cronJobsPath(props: Record<string, unknown>): string {
  return `${serveravatarProps.serverPath(props)}/cronjobs`;
}

function cronJobPath(props: Record<string, unknown>): string {
  return `${cronJobsPath(props)}/${serveravatarProps.segment({ value: props['cronJobId'], label: 'Cron Job' })}`;
}
