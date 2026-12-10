import { t } from 'i18next';

import { AdminControl } from '@/lib/admin-control';

import { adminDocs } from './admin-docs';
import { AdminResource } from './admin-resources';

const docs = ({
  label,
  path,
  control,
}: {
  label: () => string;
  path: string;
  control?: AdminControl;
}): AdminResource => ({
  kind: 'doc',
  label,
  url: adminDocs.url(path),
  control,
});

export const adminPageResources = {
  aiProviders: [
    docs({
      label: () => t('Docs'),
      path: 'admin-guide/guides/setup-ai-providers',
    }),
  ],
  aiUsage: [
    docs({
      label: () => t('Docs'),
      path: 'admin-guide/guides/ai-usage',
    }),
  ],
  pieces: [
    docs({
      label: () => t('Docs'),
      path: 'admin-guide/guides/manage-pieces',
    }),
  ],
  eventStreaming: [
    docs({
      label: () => t('Docs'),
      path: 'admin-guide/guides/event-streaming',
    }),
  ],
  sso: [
    docs({ label: () => t('Docs'), path: 'admin-guide/guides/sso' }),
  ],
} satisfies Record<string, AdminResource[]>;
