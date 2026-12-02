import { PlatformSettingKey, PlatformSettingView } from '@activepieces/shared';
import { t } from 'i18next';
import { Control } from 'react-hook-form';

import { SettingsPanel } from '@/app/components/admin';

import { SettingRow } from './setting-row';
import { SettingsFormValues } from './settings-form';

export const SettingsSections = ({
  views,
  control,
  onReset,
  disabled,
  extraRows,
}: SettingsSectionsProps) => {
  return (
    <>
      {getSections().map((section) => {
        const rows = section.rows.flatMap((row) => {
          const view = views.find((candidate) => candidate.key === row.key);
          return view ? [{ ...row, view }] : [];
        });
        if (rows.length === 0) {
          return null;
        }
        return (
          <SettingsPanel
            key={section.id}
            title={section.title}
            description={section.description}
            flush
          >
            {rows.map((row) => (
              <SettingRow
                key={row.key}
                view={row.view}
                title={row.title}
                description={row.description}
                tip={row.tip}
                placeholder={row.placeholder}
                control={control}
                onReset={onReset}
                disabled={disabled}
              />
            ))}
            {extraRows?.[section.id]}
          </SettingsPanel>
        );
      })}
    </>
  );
};

function getSections(): SectionDefinition[] {
  return [
    {
      id: 'email',
      title: t('Email (SMTP)'),
      description: t('The mail server used to send emails from this platform.'),
      rows: [
        {
          key: 'smtpHost',
          placeholder: 'smtp.example.com',
          title: t('SMTP host'),
          description: t('Address of your mail server.'),
        },
        {
          key: 'smtpPort',
          placeholder: '587',
          title: t('SMTP port'),
          description: t('Port your mail server listens on.'),
        },
        {
          key: 'smtpUsername',
          placeholder: 'user@example.com',
          title: t('SMTP username'),
          description: t('Account used to sign in to the mail server.'),
        },
        {
          key: 'smtpPassword',
          title: t('SMTP password'),
          description: t(
            'Leave empty to keep the current password. It is never shown.',
          ),
        },
        {
          key: 'smtpSenderEmail',
          placeholder: 'no-reply@example.com',
          title: t('Sender email'),
          description: t('The address emails are sent from.'),
        },
        {
          key: 'smtpSenderName',
          placeholder: 'Acme Automations',
          title: t('Sender name'),
          description: t('The name people see on emails you send.'),
        },
        {
          key: 'smtpTlsRejectUnauthorized',
          title: t('Verify TLS certificate'),
          description: t(
            'Reject mail servers whose certificate cannot be verified.',
          ),
        },
      ],
    },
    {
      id: 'access',
      title: t('Sign-up and access'),
      description: t('Who can join and what role they start with.'),
      rows: [
        {
          key: 'allowOpenSignUp',
          title: t('Allow open sign-up'),
          description: t('Let anyone create an account without an invitation.'),
        },
        {
          key: 'scimDefaultProjectRole',
          title: t('Default role for provisioned users'),
          description: t(
            'The project role given to users created through SCIM.',
          ),
        },
        {
          key: 'auditLogRetentionPaused',
          title: t('Pause audit log cleanup'),
          description: t('Stop old audit log entries from being deleted.'),
        },
      ],
    },
    {
      id: 'limits',
      title: t('Usage limits'),
      description: t('Size and time limits for tables and webhooks.'),
      rows: [
        {
          key: 'maxRecordsPerTable',
          placeholder: '10000',
          title: t('Max records per table'),
          description: t('The most rows a single table can hold.'),
        },
        {
          key: 'maxFieldsPerTable',
          placeholder: '100',
          title: t('Max fields per table'),
          description: t('The most columns a single table can have.'),
        },
        {
          key: 'webhookTimeoutSeconds',
          placeholder: '30',
          title: t('Webhook timeout (seconds)'),
          description: t('How long a webhook waits for a flow to respond.'),
        },
        {
          key: 'maxWebhookPayloadSizeMb',
          placeholder: '25',
          title: t('Max webhook payload (MB)'),
          description: t('The largest request body a webhook accepts.'),
        },
      ],
    },
    {
      id: 'flows',
      title: t('Flows'),
      description: t('Defaults for how flows run and publish.'),
      rows: [
        {
          key: 'triggerDefaultPollInterval',
          placeholder: '5',
          title: t('Default polling interval (minutes)'),
          description: t('How often polling triggers check for new data.'),
          tip: t(
            'Applies to triggers that are turned on after you save. A flow that is already on keeps its current interval until you turn it off and on again.',
          ),
        },
        {
          key: 'enableFlowOnPublish',
          title: t('Turn flows on when published'),
          description: t('Publishing a flow also switches it on.'),
        },
      ],
    },
    {
      id: 'timeouts',
      title: t('Timeouts'),
      description: t('How long flows, triggers and event deliveries may run.'),
      rows: [
        {
          key: 'flowTimeoutSeconds',
          placeholder: '600',
          title: t('Flow run timeout (seconds)'),
          description: t('The longest a single flow run may take.'),
          tip: t(
            'Workers pick up a change within a few seconds. Runs already in progress keep the old value.',
          ),
        },
        {
          key: 'triggerTimeoutSeconds',
          placeholder: '60',
          title: t('Trigger timeout (seconds)'),
          description: t('The longest a polling trigger check may take.'),
          tip: t(
            'Workers pick up a change within a few seconds. Runs already in progress keep the old value.',
          ),
        },
        {
          key: 'triggerHooksTimeoutSeconds',
          placeholder: '180',
          title: t('Trigger setup timeout (seconds)'),
          description: t(
            'The longest turning a trigger on or off, or renewing it, may take.',
          ),
          tip: t(
            'Workers pick up a change within a few seconds. Runs already in progress keep the old value.',
          ),
        },
        {
          key: 'eventDestinationTimeoutSeconds',
          placeholder: '10',
          title: t('Event destination timeout (seconds)'),
          description: t(
            'How long to wait for an event destination to accept an event.',
          ),
        },
      ],
    },
    {
      id: 'run-logs',
      title: t('Run logs and payloads'),
      description: t('When large step data is moved out of the run log.'),
      rows: [
        {
          key: 'flowRunLogSliceThresholdKb',
          placeholder: '32',
          title: t('Step output offload size (KB)'),
          description: t(
            'Step outputs larger than this are kept in file storage, not in the run log.',
          ),
          tip: t(
            'Workers pick up a change within a few seconds. Runs already in progress keep the old value.',
          ),
        },
        {
          key: 'flowRunLogInputTruncateThresholdKb',
          placeholder: '2',
          title: t('Step input shortening size (KB)'),
          description: t(
            'Step inputs larger than this are shortened in the run log. The step still receives the full value.',
          ),
          tip: t(
            'Workers pick up a change within a few seconds. Runs already in progress keep the old value.',
          ),
        },
        {
          key: 'webhookPayloadInlineThresholdKb',
          placeholder: '512',
          title: t('Webhook payload offload size (KB)'),
          description: t(
            'Webhook payloads larger than this are kept in file storage until the flow runs.',
          ),
        },
      ],
    },
    {
      id: 'pieces',
      title: t('Pieces and connections'),
      description: t('How pieces are synced and how connections are checked.'),
      rows: [
        {
          key: 'piecesSyncMode',
          title: t('Piece sync'),
          description: t(
            'Keep the list of official pieces up to date automatically.',
          ),
        },
        {
          key: 'enforceConnectionPieceBinding',
          title: t('Match connections to their piece'),
          description: t(
            'A step can only use a connection created for the same piece.',
          ),
          tip: t(
            'Workers pick up a change within a few seconds. Runs already in progress keep the old value.',
          ),
        },
        {
          key: 'appWebhookSecrets',
          title: t('App webhook secrets'),
          description: t(
            'Signing secrets for app triggers such as Slack, as a JSON object.',
          ),
          tip: t(
            'Workers pick up a change within a few seconds. Runs already in progress keep the old value.',
          ),
        },
        {
          key: 'toolSearchEnabled',
          title: t('Tool search for AI agents'),
          description: t(
            'Let agents connected through MCP search piece actions and triggers.',
          ),
        },
      ],
    },
    {
      id: 'concurrency',
      title: t('Concurrency'),
      description: t('How many flow runs can happen at the same time.'),
      rows: [
        {
          key: 'projectRateLimiterEnabled',
          title: t('Limit runs per project'),
          description: t('Cap how many runs each project can run at once.'),
        },
        {
          key: 'defaultConcurrentJobsLimit',
          placeholder: '5',
          title: t('Default runs per project'),
          description: t(
            'The cap applied to projects without their own. It only applies while the limit above is on.',
          ),
        },
      ],
    },
  ];
}

type SettingsSectionsProps = {
  views: PlatformSettingView[];
  control: Control<SettingsFormValues>;
  onReset: (view: PlatformSettingView) => void;
  disabled: boolean;
  extraRows?: Partial<Record<string, React.ReactNode>>;
};

type SectionDefinition = {
  id: string;
  title: string;
  description: string;
  rows: {
    key: PlatformSettingKey;
    title: string;
    description: string;
    tip?: string;
    placeholder?: string;
  }[];
};
