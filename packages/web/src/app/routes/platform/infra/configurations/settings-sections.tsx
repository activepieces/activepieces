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
                placeholder={row.placeholder}
                max={row.max}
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
          placeholder: 'smtp.example.com',
          title: t('SMTP host'),
          description: t('Address of your mail server.'),
        },
        {
          key: 'smtpPort',
          placeholder: '587',
          max: 65535,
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
            'Leave empty to keep a password saved here. It is never shown.',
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
    placeholder?: string;
    max?: number;
  }[];
};
