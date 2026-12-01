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
                control={control}
                onReset={onReset}
                disabled={disabled}
              />
            ))}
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
          title: t('SMTP host'),
          description: t('Address of your mail server.'),
        },
        {
          key: 'smtpPort',
          title: t('SMTP port'),
          description: t('Port your mail server listens on.'),
        },
        {
          key: 'smtpUsername',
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
          title: t('Sender email'),
          description: t('The address emails are sent from.'),
        },
        {
          key: 'smtpSenderName',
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
      ],
    },
    {
      id: 'limits',
      title: t('Usage limits'),
      description: t('Size and time limits for tables and webhooks.'),
      rows: [
        {
          key: 'maxRecordsPerTable',
          title: t('Max records per table'),
          description: t('The most rows a single table can hold.'),
        },
        {
          key: 'maxFieldsPerTable',
          title: t('Max fields per table'),
          description: t('The most columns a single table can have.'),
        },
        {
          key: 'webhookTimeoutSeconds',
          title: t('Webhook timeout (seconds)'),
          description: t('How long a webhook waits for a flow to respond.'),
        },
        {
          key: 'maxWebhookPayloadSizeMb',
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
          title: t('Default runs per project'),
          description: t('The cap applied to projects without their own.'),
        },
      ],
    },
    {
      id: 'retention',
      title: t('Data retention'),
      description: t('How long run data is kept.'),
      rows: [
        {
          key: 'executionDataRetentionDays',
          title: t('Keep run data for (days)'),
          description: t('Older run data is deleted automatically.'),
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
  }[];
};
