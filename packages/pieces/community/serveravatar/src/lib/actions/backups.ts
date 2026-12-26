import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { serveravatarActions } from '../common/actions';
import { serveravatarApi } from '../common/client';
import { serveravatarProps } from '../common/props';

const SCHEDULES = [
  'Every Hour',
  'Every 3 Hours',
  'Every 6 Hours',
  'Every 12 Hours',
  'Every Day',
  'Every 2 Days',
  'Every Week',
  'Every Month',
  'Twice a Month',
  'Every 3 Months',
  'Every 6 Months',
  'Every Year',
];
const RETENTION_PERIODS = ['1 Month', '2 Months', '3 Months', '6 Months', '12 Months', '24 Months'];
const PROVIDERS = [
  { label: 'ServerAvatar storage', value: 'serveravatar' },
  { label: 'Google Drive', value: 'gdrive' },
  { label: 'Amazon S3', value: 'amazon_s3' },
  { label: 'Dropbox', value: 'dropbox' },
  { label: 'Wasabi', value: 'wasabi' },
  { label: 'Custom S3', value: 'custom_s3' },
];

export const backupActions = [
  serveravatarActions.finder({
    name: 'find_backups',
    displayName: 'Find Backups',
    description: 'List the backups of an organization',
    ai: 'Lists the backups of a ServerAvatar organization as rows with application, database, size, status, storage provider and dates. Use it to find the ID of a backup before restoring or downloading it.',
    props: serveravatarProps.onOrganization(),
    path: (props) => backupsPath(props),
  }),
  serveravatarActions.simple({
    name: 'create_backup',
    displayName: 'Create Backup',
    description: 'Back up an application now, or set up a backup schedule for it',
    ai: 'Starts a backup of one ServerAvatar application (files, database or both) to a connected cloud storage account right away, or, with Repeat on a Schedule on, creates a backup plan that repeats. The backup runs in the background: the answer only confirms that it started, and Find Backups shows it when done.',
    idempotent: false,
    classification: 'WRITE',
    props: {
      ...serveravatarProps.onApplication(),
      type: serveravatarProps.choice({
        displayName: 'What to Back Up',
        description: 'The parts of the application to back up.',
        required: true,
        defaultValue: 'application',
        options: [
          { label: 'Files and database', value: 'application' },
          { label: 'Files only', value: 'filesystem' },
          { label: 'Database only', value: 'database' },
        ],
      }),
      databaseId: serveravatarProps.database({
        description: 'The database of the application. Needed when What to Back Up includes the database.',
        required: false,
      }),
      provider: serveravatarProps.choice({
        displayName: 'Storage Provider',
        description: 'The kind of storage the backup goes to. It must match the Storage Account below.',
        required: true,
        options: PROVIDERS,
      }),
      storageProviderId: serveravatarProps.storageProvider({
        description: 'The connected cloud storage account to keep the backup in. Connect storage accounts in ServerAvatar.',
      }),
      retentionPeriod: serveravatarProps.choice({
        displayName: 'Keep For',
        description: 'How long ServerAvatar keeps the backup. Needed when Storage Provider is ServerAvatar storage.',
        required: false,
        options: RETENTION_PERIODS,
      }),
      name: Property.ShortText({
        displayName: 'Backup Name',
        description: 'A name for this backup. Only used for a backup that runs now, not for a schedule.',
        required: false,
      }),
      applicationExtension: serveravatarProps.choice({
        displayName: 'File Archive Format',
        description: 'The format of the archive of the files.',
        required: false,
        advanced: true,
        defaultValue: '.tar.gz',
        options: ['.tar.gz', '.tar'],
      }),
      databaseExtension: serveravatarProps.choice({
        displayName: 'Database Dump Format',
        description: 'The format of the dump of the database.',
        required: false,
        advanced: true,
        defaultValue: '.sql.gz',
        options: ['.sql.gz', '.sql'],
      }),
      automaticBackup: Property.Checkbox({
        displayName: 'Repeat on a Schedule',
        description: 'Turn on to create a backup plan that repeats on the Schedule below, instead of one backup now.',
        required: false,
        defaultValue: false,
        advanced: true,
      }),
      schedule: serveravatarProps.choice({
        displayName: 'Schedule',
        description: 'How often the backup repeats. Needed when Repeat on a Schedule is on.',
        required: false,
        advanced: true,
        options: SCHEDULES,
      }),
      startBackup: Property.ShortText({
        displayName: 'First Scheduled Backup At',
        description: 'When a scheduled backup first runs, as YYYY-MM-DD HH:mm in the future, for example 2027-01-31 17:45. Leave empty to start now.',
        required: false,
        advanced: true,
      }),
    },
    request: (props) => {
      const type = serveravatarProps.need({ value: props['type'], label: 'What to Back Up' });
      const automatic = props['automaticBackup'] === true;
      const schedule = serveravatarApi.text(props['schedule']);
      const startBackup = serveravatarApi.text(props['startBackup']);
      const databaseId = serveravatarApi.text(props['databaseId']);
      if (automatic && schedule === undefined) {
        throw new Error('Schedule is required when Repeat on a Schedule is on.');
      }
      return {
        method: HttpMethod.POST,
        path: `${serveravatarProps.serverPath(props)}/backups`,
        body: {
          provider: serveravatarProps.need({ value: props['provider'], label: 'Storage Provider' }),
          cloud_storage_provider_id: serveravatarApi.numericId(
            serveravatarProps.need({ value: props['storageProviderId'], label: 'Storage Account' })
          ),
          automatic_backup: automatic,
          type,
          application_id: serveravatarApi.numericId(serveravatarProps.need({ value: props['applicationId'], label: 'Application' })),
          ...serveravatarApi.defined({
            database_id: databaseId === undefined ? undefined : serveravatarApi.numericId(databaseId),
            retention_period: serveravatarApi.text(props['retentionPeriod']),
            name: automatic ? undefined : serveravatarApi.text(props['name']),
            application_extension: type === 'database' ? undefined : (serveravatarApi.text(props['applicationExtension']) ?? '.tar.gz'),
            database_extension: type === 'filesystem' ? undefined : (serveravatarApi.text(props['databaseExtension']) ?? '.sql.gz'),
            schedule: automatic ? schedule : undefined,
            start_backup_from_now: automatic ? startBackup === undefined : undefined,
            start_backup: automatic ? startBackup : undefined,
          }),
        },
      };
    },
  }),
  serveravatarActions.simple({
    name: 'restore_backup',
    displayName: 'Restore Backup',
    description: 'Restore a backup onto its own server. This overwrites the current files and database of the site.',
    ai: 'Restores one ServerAvatar backup onto the server it was taken from, overwriting the current files and database of that application with the backup. What is overwritten cannot be recovered, so take a fresh backup first when in doubt. The restore runs in the background.',
    idempotent: false,
    classification: 'DESTRUCTIVE',
    props: {
      ...serveravatarProps.onOrganization(),
      backupId: serveravatarProps.backup({ description: 'The backup to restore. The site is put back the way it was in this backup.' }),
    },
    request: (props) => ({ method: HttpMethod.GET, path: `${backupPath(props)}/restore` }),
  }),
  serveravatarActions.simple({
    name: 'get_backup_download_link',
    displayName: 'Get Backup Download Link',
    description: 'Get a temporary link to download the files or the database of a backup',
    ai: 'Returns a temporary download link for the file archive or the database dump of one ServerAvatar backup. The link is temporary, so use it right away, and anyone who has it can download the backup.',
    idempotent: true,
    classification: 'READ',
    props: {
      ...serveravatarProps.onOrganization(),
      backupId: serveravatarProps.backup({ description: 'The backup to download.' }),
      part: serveravatarProps.choice({
        displayName: 'What to Download',
        description: 'The part of the backup the link is for.',
        required: true,
        defaultValue: 'filesystem',
        options: [
          { label: 'Files', value: 'filesystem' },
          { label: 'Database', value: 'database' },
        ],
      }),
    },
    request: (props) => {
      const part = serveravatarProps.need({ value: props['part'], label: 'What to Download' });
      if (part !== 'filesystem' && part !== 'database') {
        throw new Error('What to Download must be "filesystem" or "database".');
      }
      return { method: HttpMethod.GET, path: `${backupPath(props)}/${part}/download` };
    },
  }),
];

function backupsPath(props: Record<string, unknown>): string {
  return `${serveravatarProps.organizationPath(props)}/backups`;
}

function backupPath(props: Record<string, unknown>): string {
  return `${backupsPath(props)}/${serveravatarProps.segment({ value: props['backupId'], label: 'Backup' })}`;
}
