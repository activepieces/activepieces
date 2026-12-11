import { VariablesPage } from '../variables';

import { useConnectionsView } from './connections-view';

import { AppConnectionsPage } from '.';
import { t } from 'i18next';
import { useAssistantContext } from '@/features/assistant/assistant-context';

export function ConnectionsAndVariablesPage() {
  const view = useConnectionsView();
  useAssistantContext({
    kind: 'connections',
    label: view === 'variables' ? t('Variables') : t('Connections'),
  });
  return view === 'variables' ? <VariablesPage /> : <AppConnectionsPage />;
}
