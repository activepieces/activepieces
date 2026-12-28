import { t } from 'i18next';
import { Table2, Workflow } from 'lucide-react';

import { ALL_FLOWS_ROUTE, ALL_TABLES_ROUTE } from '@/lib/route-utils';

import { ApSidebarItem } from './ap-sidebar-item';

export function AllItemsNavItems() {
  return (
    <>
      <ApSidebarItem
        type="link"
        to={ALL_FLOWS_ROUTE}
        icon={Workflow}
        label={t('Workflows')}
      />
      <ApSidebarItem
        type="link"
        to={ALL_TABLES_ROUTE}
        icon={Table2}
        label={t('Tables')}
      />
    </>
  );
}
